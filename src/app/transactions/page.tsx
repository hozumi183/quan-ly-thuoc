import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function TransactionsPage() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Lịch sử giao dịch</CardTitle>
          <Badge variant="secondary">Giai đoạn 6</Badge>
        </div>
        <CardDescription>
          Chức năng tra cứu, lọc lịch sử nhập/xuất theo ngày &amp; tên thuốc và xuất file CSV/Excel sẽ được triển khai ở Giai đoạn 6.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Đường dẫn <code>/transactions</code> đã sẵn sàng.
      </CardContent>
    </Card>
  );
}
