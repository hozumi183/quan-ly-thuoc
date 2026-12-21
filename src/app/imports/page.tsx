import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function ImportsPage() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Quản lý Nhập kho</CardTitle>
          <Badge variant="secondary">Giai đoạn 3</Badge>
        </div>
        <CardDescription>
          Chức năng lập phiếu nhập từ nhà cung cấp kèm Số lô &amp; Hạn sử dụng và tự động cộng dồn tồn kho sẽ được triển khai ở Giai đoạn 3.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Đường dẫn <code>/imports</code> đã sẵn sàng.
      </CardContent>
    </Card>
  );
}
