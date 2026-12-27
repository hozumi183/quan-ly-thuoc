import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-error";
import type {
  DoseComboDTO,
  DoseComboInput,
  DoseComboItemDTO,
} from "@/lib/validations/combo";

const COMBO_INCLUDE = {
  items: {
    include: {
      medicine: {
        select: {
          id: true,
          code: true,
          name: true,
          activeIngredient: true,
          unit: true,
          sellPrice: true,
          isActive: true,
          units: {
            orderBy: [{ conversionRate: "asc" as const }, { name: "asc" as const }],
            select: {
              id: true,
              name: true,
              conversionRate: true,
              sellPrice: true,
              barcode: true,
            },
          },
        },
      },
    },
    orderBy: [{ id: "asc" as const }],
  },
};

type RawCombo = Awaited<
  ReturnType<typeof prisma.doseCombo.findMany<{ include: typeof COMBO_INCLUDE }>>
>[number];

function mapComboToDTO(combo: RawCombo): DoseComboDTO {
  let estimatedDayTotal = 0;

  const items: DoseComboItemDTO[] = combo.items.map((item) => {
    const med = item.medicine;
    const rate = item.conversionRate > 0 ? item.conversionRate : 1;
    const matchedUnit =
      rate > 1 && item.unitName
        ? med.units.find(
            (u) => u.name.toLowerCase() === item.unitName!.toLowerCase()
          )
        : undefined;

    const isDivisible = rate > 1 && item.quantity % rate === 0;
    const displayQuantity = isDivisible ? item.quantity / rate : item.quantity;
    const effectiveUnitName =
      isDivisible && item.unitName ? item.unitName : null;
    const effectiveRate = isDivisible ? rate : 1;

    const estimatedDayPrice =
      effectiveRate > 1 && matchedUnit
        ? displayQuantity * matchedUnit.sellPrice
        : item.quantity * med.sellPrice;

    estimatedDayTotal += estimatedDayPrice;

    return {
      id: item.id,
      medicineId: item.medicineId,
      medicineCode: med.code,
      medicineName: med.name,
      medicineActiveIngredient: med.activeIngredient,
      medicineUnit: med.unit,
      medicineSellPrice: med.sellPrice,
      medicineIsActive: med.isActive,
      medicineUnits: med.units.map((u) => ({
        id: u.id,
        name: u.name,
        conversionRate: u.conversionRate,
        sellPrice: u.sellPrice,
        barcode: u.barcode ?? null,
      })),
      quantity: item.quantity,
      unitName: effectiveUnitName,
      conversionRate: effectiveRate,
      displayQuantity,
      estimatedDayPrice,
    };
  });

  return {
    id: combo.id,
    name: combo.name,
    description: combo.description,
    isActive: combo.isActive,
    estimatedDayTotal,
    createdAt: combo.createdAt.toISOString(),
    updatedAt: combo.updatedAt.toISOString(),
    items,
  };
}

async function resolveValidatedComboItems(items: DoseComboInput["items"]) {
  const uniqueIds = Array.from(new Set(items.map((i) => i.medicineId)));
  const medicines = await prisma.medicine.findMany({
    where: { id: { in: uniqueIds }, isActive: true },
    select: {
      id: true,
      name: true,
      unit: true,
      units: {
        select: { name: true, conversionRate: true },
      },
    },
  });

  if (medicines.length !== uniqueIds.length) {
    throw new AppError(
      "Có mặt hàng thuốc không tồn tại hoặc đã ngừng kinh doanh.",
      400
    );
  }

  const medById = new Map(medicines.map((m) => [m.id, m]));

  return items.map((item) => {
    const med = medById.get(item.medicineId)!;
    let resolvedUnitName: string | null = null;
    let resolvedRate = 1;

    if (
      item.unitName &&
      item.unitName.toLowerCase() !== med.unit.toLowerCase()
    ) {
      const matched = med.units.find(
        (u) => u.name.toLowerCase() === item.unitName!.toLowerCase()
      );
      if (!matched) {
        throw new AppError(
          `Đơn vị "${item.unitName}" không thuộc cấu hình của thuốc "${med.name}".`,
          400
        );
      }
      resolvedUnitName = matched.name;
      resolvedRate = matched.conversionRate;
    }

    // `item.quantity` từ form là số lượng theo đơn vị gốc (hoặc nếu client gửi theo đơn vị quy đổi -> đảm bảo >= resolvedRate và chia hết;
    // để nhất quán 100%, nếu unitName được chọn và conversionRate > 1 thì chuẩn hóa quantity theo đơn vị gốc)
    const baseQty = item.quantity;
    if (baseQty < 1) {
      throw new AppError(
        `Số lượng của thuốc "${med.name}" phải lớn hơn 0.`,
        400
      );
    }

    return {
      medicineId: med.id,
      quantity: baseQty,
      unitName: resolvedUnitName,
      conversionRate: resolvedRate,
    };
  });
}

export async function getDoseCombos(options?: {
  includeInactive?: boolean;
}): Promise<DoseComboDTO[]> {
  const combos = await prisma.doseCombo.findMany({
    where: options?.includeInactive ? undefined : { isActive: true },
    include: COMBO_INCLUDE,
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });

  return combos.map(mapComboToDTO);
}

export async function createDoseCombo(
  input: DoseComboInput
): Promise<DoseComboDTO> {
  const resolvedItems = await resolveValidatedComboItems(input.items);

  const created = await prisma.doseCombo.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      isActive: input.isActive ?? true,
      items: {
        create: resolvedItems,
      },
    },
    include: COMBO_INCLUDE,
  });

  return mapComboToDTO(created);
}

export async function updateDoseCombo(
  id: string,
  input: DoseComboInput
): Promise<DoseComboDTO> {
  const existing = await prisma.doseCombo.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Không tìm thấy đơn liều mẫu cần cập nhật.", 404);
  }

  const resolvedItems = await resolveValidatedComboItems(input.items);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.doseComboItem.deleteMany({ where: { comboId: id } });
    return tx.doseCombo.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description ?? null,
        isActive: input.isActive ?? true,
        items: {
          create: resolvedItems,
        },
      },
      include: COMBO_INCLUDE,
    });
  });

  return mapComboToDTO(updated);
}

export async function deleteDoseCombo(id: string): Promise<void> {
  const existing = await prisma.doseCombo.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Không tìm thấy đơn liều mẫu cần xóa.", 404);
  }
  await prisma.doseCombo.delete({ where: { id } });
}
