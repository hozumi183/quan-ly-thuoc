import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-error";
import { normalizeVietnamese } from "@/lib/utils";
import type {
  CreateCustomerInput,
  CustomerDTO,
  CustomerInvoiceHistoryDTO,
  UpdateCustomerInput,
} from "@/lib/validations/customer";

export async function searchCustomers(params?: {
  q?: string;
  limit?: number;
}): Promise<CustomerDTO[]> {
  const limit = Math.min(50, Math.max(1, params?.limit ?? 30));
  const rawQuery = params?.q?.trim() ?? "";
  const normalizedQuery = normalizeVietnamese(rawQuery);

  const allCustomers = await prisma.customer.findMany({
    orderBy: [{ updatedAt: "desc" }, { name: "asc" }],
    include: {
      _count: {
        select: {
          invoices: {
            where: { status: "COMPLETED" },
          },
        },
      },
    },
    ...(normalizedQuery ? {} : { take: limit }),
  });

  const filtered = normalizedQuery
    ? allCustomers
        .filter((c) => {
          const hay = normalizeVietnamese(
            `${c.name} ${c.phone ?? ""} ${c.note ?? ""}`
          );
          return hay.includes(normalizedQuery);
        })
        .slice(0, limit)
    : allCustomers;

  return filtered.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    note: c.note,
    invoiceCount: c._count.invoices,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }));
}

export async function createCustomer(
  input: CreateCustomerInput
): Promise<CustomerDTO> {
  if (input.phone) {
    const existing = await prisma.customer.findUnique({
      where: { phone: input.phone },
      select: { id: true, name: true },
    });
    if (existing) {
      throw new AppError(
        `Số điện thoại "${input.phone}" đã thuộc về khách hàng "${existing.name}".`,
        409
      );
    }
  }

  const created = await prisma.customer.create({
    data: {
      name: input.name,
      phone: input.phone ?? null,
      note: input.note ?? null,
    },
  });

  return {
    id: created.id,
    name: created.name,
    phone: created.phone,
    note: created.note,
    invoiceCount: 0,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateCustomer(
  input: UpdateCustomerInput
): Promise<CustomerDTO> {
  const existing = await prisma.customer.findUnique({
    where: { id: input.id },
    include: {
      _count: {
        select: {
          invoices: { where: { status: "COMPLETED" } },
        },
      },
    },
  });

  if (!existing) {
    throw new AppError("Không tìm thấy hồ sơ khách hàng cần cập nhật.", 404);
  }

  if (input.phone && input.phone !== existing.phone) {
    const duplicate = await prisma.customer.findUnique({
      where: { phone: input.phone },
      select: { id: true, name: true },
    });
    if (duplicate && duplicate.id !== input.id) {
      throw new AppError(
        `Số điện thoại "${input.phone}" đã được sử dụng bởi khách hàng "${duplicate.name}".`,
        409
      );
    }
  }

  const updated = await prisma.customer.update({
    where: { id: input.id },
    data: {
      name: input.name,
      phone: input.phone ?? null,
      note: input.note ?? null,
    },
  });

  return {
    id: updated.id,
    name: updated.name,
    phone: updated.phone,
    note: updated.note,
    invoiceCount: existing._count.invoices,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function getCustomerRecentInvoices(
  customerId: string,
  limit = 5
): Promise<{
  customer: CustomerDTO;
  invoices: CustomerInvoiceHistoryDTO[];
}> {
  const safeLimit = Math.min(10, Math.max(1, limit));

  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    include: {
      _count: {
        select: {
          invoices: { where: { status: "COMPLETED" } },
        },
      },
    },
  });

  if (!customer) {
    throw new AppError("Không tìm thấy hồ sơ khách hàng.", 404);
  }

  const rawInvoices = await prisma.saleInvoice.findMany({
    where: {
      customerId,
      status: "COMPLETED",
    },
    orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
    take: safeLimit,
    include: {
      items: {
        include: {
          medicine: {
            select: { code: true, name: true, unit: true },
          },
        },
      },
    },
  });

  // Gộp các dòng tách lô FEFO của cùng (thuốc + đơn vị bán + đơn giá) trong cùng hóa đơn để giữ đúng đơn vị khách đã mua
  const invoices: CustomerInvoiceHistoryDTO[] = rawInvoices.map((inv) => {
    const grouped = new Map<
      string,
      {
        medicineId: string;
        medicineCode: string;
        medicineName: string;
        medicineUnit: string;
        unitName: string;
        conversionRate: number;
        totalBaseQty: number;
        unitPrice: number;
        subtotal: number;
      }
    >();

    let subtotalAmount = 0;
    for (const item of inv.items) {
      const lineSub = Number(item.subtotal);
      subtotalAmount += lineSub;
      const uName = item.unitName?.trim() || item.medicine.unit;
      const rate = item.conversionRate && item.conversionRate > 0 ? item.conversionRate : 1;
      const key = `${item.medicineId}|${uName.toLowerCase()}|${rate}|${item.unitPrice}`;
      const existingLine = grouped.get(key);
      if (existingLine) {
        existingLine.totalBaseQty += item.quantity;
        existingLine.subtotal += lineSub;
      } else {
        grouped.set(key, {
          medicineId: item.medicineId,
          medicineCode: item.medicine.code,
          medicineName: item.medicine.name,
          medicineUnit: item.medicine.unit,
          unitName: uName,
          conversionRate: rate,
          totalBaseQty: item.quantity,
          unitPrice: item.unitPrice,
          subtotal: lineSub,
        });
      }
    }

    const items = Array.from(grouped.values()).map((g) => {
      const isWholeConverted =
        g.conversionRate > 1 && g.totalBaseQty % g.conversionRate === 0;
      const effectiveUnitName = isWholeConverted ? g.unitName : g.medicineUnit;
      const effectiveRate = isWholeConverted ? g.conversionRate : 1;
      const effectiveInputQty = isWholeConverted
        ? g.totalBaseQty / g.conversionRate
        : g.totalBaseQty;
      const effectiveUnitPrice = isWholeConverted
        ? g.unitPrice
        : g.totalBaseQty > 0
          ? Math.round(g.subtotal / g.totalBaseQty)
          : g.unitPrice;

      return {
        medicineId: g.medicineId,
        medicineCode: g.medicineCode,
        medicineName: g.medicineName,
        medicineUnit: g.medicineUnit,
        quantity: g.totalBaseQty,
        unitName: effectiveUnitName,
        conversionRate: effectiveRate,
        inputQuantity: effectiveInputQty,
        unitPrice: effectiveUnitPrice,
        subtotal: g.subtotal,
      };
    });

    return {
      id: inv.id,
      code: inv.code,
      saleDate: inv.saleDate.toISOString(),
      subtotalAmount,
      discountAmount: Number(inv.discountAmount),
      totalAmount: Number(inv.totalAmount),
      paymentMethod: inv.paymentMethod,
      note: inv.note,
      items,
    };
  });

  return {
    customer: {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      note: customer.note,
      invoiceCount: customer._count.invoices,
      createdAt: customer.createdAt.toISOString(),
      updatedAt: customer.updatedAt.toISOString(),
    },
    invoices,
  };
}
