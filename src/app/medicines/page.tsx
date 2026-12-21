import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function MedicinesPage() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Danh mục thuốc</CardTitle>
          <Badge variant="secondary">Giai đoạn 2</Badge>
        </div>
        <CardDescription>
          Chức năng thêm/sửa/xóa mềm thuốc, tra cứu theo hoạt chất và xem tồn kho theo từng lô sẽ được triển khai ở Giai đoạn 2.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Đường dẫn <code>/medicines</code> đã sẵn sàng.
      </CardContent>
    </Card>
  );
}
