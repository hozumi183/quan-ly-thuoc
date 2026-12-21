import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function PosPage() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Bán hàng / Xuất kho (POS)</CardTitle>
          <Badge variant="secondary">Giai đoạn 4</Badge>
        </div>
        <CardDescription>
          Chức năng lập hóa đơn bán lẻ, tự động trừ tồn kho theo nguyên tắc FEFO và chặn bán vượt tồn sẽ được triển khai ở Giai đoạn 4.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Đường dẫn <code>/pos</code> đã sẵn sàng.
      </CardContent>
    </Card>
  );
}
