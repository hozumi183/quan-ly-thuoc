import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
import {
  createCustomerSchema,
  updateCustomerSchema,
} from "@/lib/validations/customer";
import {
  createCustomer,
  searchCustomers,
  updateCustomer,
} from "@/lib/services/customer-service";

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    const limitParam = searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;

    const customers = await searchCustomers({
      q,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
    return NextResponse.json({ customers });
  } catch (error) {
    return handleApiError(error, "GET /api/customers");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await parseJsonBody(request);
    const parsed = createCustomerSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Thông tin khách hàng không hợp lệ.",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const customer = await createCustomer(parsed.data);
    return NextResponse.json({ customer }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/customers");
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await parseJsonBody(request);
    const parsed = updateCustomerSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error:
            firstIssue?.message ?? "Dữ liệu cập nhật khách hàng không hợp lệ.",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const customer = await updateCustomer(parsed.data);
    return NextResponse.json({ customer });
  } catch (error) {
    return handleApiError(error, "PATCH /api/customers");
  }
}
