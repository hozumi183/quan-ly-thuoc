import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatVND } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Pill,
  AlertTriangle,
  Clock,
  TrendingUp,
  ArrowRight,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const in60Days = new Date(today);
  in60Days.setDate(in60Days.getDate() + 60);

  const [medicines, expiringBatchesCount, todaySales] = await Promise.all([
    prisma.medicine.findMany({
      where: { isActive: true },
      include: {
        batches: {
          where: {
            remainingQty: { gt: 0 },
            expiryDate: { gte: today },
          },
        },
      },
    }),
    prisma.medicineBatch.count({
      where: {
        remainingQty: { gt: 0 },
        expiryDate: { gte: today, lte: in60Days },
      },
    }),
    prisma.saleInvoice.aggregate({
      where: { saleDate: { gte: today } },
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
  ]);

  const lowStockCount = medicines.filter((m) => {
    const validStock = m.batches.reduce((sum, b) => sum + b.remainingQty, 0);
    return validStock < m.minStock;
  }).length;

  const todayRevenue = todaySales._sum.totalAmount ?? 0;

  return (
    <div className="space-y-6">
      {/* KPI Overview */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tổng mặt hàng thuốc
            </CardTitle>
            <Pill className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{medicines.length}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Đang kinh doanh trong danh mục
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Doanh thu hôm nay
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatVND(todayRevenue)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {todaySales._count.id} hóa đơn bán lẻ
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Thuốc sắp hết hàng
            </CardTitle>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-700">
              {lowStockCount}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Dưới ngưỡng tồn tối thiểu
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Lô sắp hết hạn (60 ngày)
            </CardTitle>
            <Clock className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {expiringBatchesCount}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Cần ưu tiên xuất bán (FEFO)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Stage 1 status banner */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base">
                Hạ tầng Giai đoạn 1 đã sẵn sàng
              </CardTitle>
              <CardDescription>
                Cơ sở dữ liệu SQLite + Prisma ORM đã khởi tạo cùng dữ liệu mẫu
                thực tế. Các biểu đồ và bảng cảnh báo chi tiết sẽ hoàn thiện ở
                Giai đoạn 5.
              </CardDescription>
            </div>
            <Badge variant="success">Database kết nối thành công</Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Link href="/medicines">
            <Button variant="outline" size="sm">
              Danh mục thuốc <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link href="/imports">
            <Button variant="outline" size="sm">
              Nhập kho <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link href="/pos">
            <Button variant="outline" size="sm">
              Bán hàng (POS) <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link href="/transactions">
            <Button variant="outline" size="sm">
              Lịch sử giao dịch <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
