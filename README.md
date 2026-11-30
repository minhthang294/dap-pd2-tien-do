# Báo cáo tiến độ thi công – Phân đoạn 2, cảng DAP

- Trang xem báo cáo: https://minhthang294.github.io/dap-pd2-tien-do/
- Form nhập tiến độ: https://minhthang294.github.io/dap-pd2-tien-do/nhap.html
- File Excel: `Bao_cao_tien_do_PD2_29-11-2026.xlsx` (số liệu đến hết 29/11/2026).

Trang lấy số liệu trực tiếp từ sổ tiến độ trên Google Sheet mỗi lần mở. Nếu không đọc được sổ, trang hiển thị bản lưu đến hết 29/11/2026. Mặc định dùng Sheet PD2 (`DEFAULT_SHEET` trong `common.js`); `?sheet=<ID>` để chọn công trình khác.

## Dùng form nhập (điện thoại)

1. Mở `nhap.html` (mặc định PD2) hoặc `nhap.html?sheet=<ID>` của công trình khác.
2. Nhập **Người nhập** (máy nhớ lại lần sau) và **Ngày** (mặc định hôm nay).
3. Gõ tin vào ô lớn. Viết **công tác trước, mã sau**; có thể gõ nhiều mã, nhiều công tác trong một tin:
   - `đục I49, 51, 55` → I49, I51, I55 xong công tác đục.
   - `bọc vỏ F54 F55, đổ vữa G50` → bọc vỏ F54/F55 và đổ vữa G50.
   - `đục, lăn keo I49` → một mã, hai công tác.
   - `bắt đầu dán sợi I49` → ghi Bắt đầu; không ghi "bắt đầu" thì hiểu là Xong.
   - `ngày 28/11 trám vá H53` → lấy ngày 28/11 thay cho ngày đang chọn.
   - `đục dầm F66-67`, `dầm A-B-153` → mã dầm; `trám vá dầm F-66-67` là tháo ván khuôn, `trám vá I49` là trám vá cọc.
   - `nghiệm thu bọc vỏ NT-31 F54, F55` → mỗi mã một dòng Nghiệm thu kèm số biên bản.
   - `đục hàng I đến I88` → mọi cọc hàng I số ≤ 88 chưa xong công tác đục.
4. Xem trước: mỗi nhóm công tác có chip mã, nút đổi **Bắt đầu / Xong**, cảnh báo vàng (đã xong rồi, chưa xong bước trước). Bấm chip để bỏ mã; bấm "Khôi phục" nếu bỏ nhầm.
5. Mã ngoài danh mục hiện màu cam. Chỉ lưu khi đánh dấu **"Đúng mã này, thêm làm phát sinh"**; bỏ chọn thì không lưu mã đó.
6. Bấm nút **Lưu N dòng**. Mất mạng thì tin được xếp hàng trong máy, tự gửi lại khi có mạng hoặc mở lại trang. Nút Hủy ở "5 lần nhập gần nhất" đánh dấu **Đã hủy** (không xóa dữ liệu).
7. Link "Bảng tiến độ" ở đầu trang mở dashboard cùng công trình.

## Cấu trúc Google Sheet

- `Cấu hình`: cột A khóa, B giá trị. Các khóa: `Tên công trình`, `Mô tả`, `Link Apps Script`, `Hạn hoàn thành`.
- `Danh mục`: Mã | Loại (Cọc/Dầm) | Nhóm | t (cm) | Khu vực | Nguồn (Thiết kế / Phát sinh ngoài thiết kế) | Ghi chú.
- `Nhật ký`: mỗi dòng là 1 mã × 1 công tác × 1 trạng thái. Cột L ghi "Đã hủy" để bỏ qua.
- `Bảng tiến độ`: do Apps Script dựng lại sau mỗi lần ghi, không sửa tay.
- Tab cũ `Tiến độ`, `Tổng hợp` giữ nguyên.

## Deploy Apps Script (lần đầu)

1. Mở Google Sheet → **Tiện ích mở rộng → Apps Script**.
2. Xóa nội dung mặc định, dán toàn bộ `apps-script/Code.gs`, bấm **Lưu**.
3. Chọn hàm `setup` trên thanh công cụ → **Chạy**, cấp quyền khi Google hỏi. Hàm này tạo các tab/tiêu đề còn thiếu và dựng `Bảng tiến độ`.
4. **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Bấm **Deploy**, cấp quyền, rồi copy **Web app URL** (dạng `https://script.google.com/macros/s/.../exec`).
5. Mở tab `Cấu hình`, dán URL vào dòng **Link Apps Script**.
6. Mở `nhap.html`, nhập thử một tin, bấm Lưu; kiểm tra tab `Nhật ký` và `Bảng tiến độ`.

Khi sửa `Code.gs`: **Deploy → Manage deployments → biểu tượng bút → New version → Deploy** để giữ nguyên URL. Nếu tạo deployment mới thì phải dán lại URL vào `Cấu hình`.

## Tạo công trình mới

1. Mở Sheet mẫu PD2 → **File → Make a copy**, đặt tên công trình.
2. Trong bản copy: **Tiện ích mở rộng → Apps Script**, dán `apps-script/Code.gs`, chạy `setup`, deploy Web app (Execute as Me, Anyone).
3. Dán Web app URL vào `Cấu hình` → `Link Apps Script`; điền `Tên công trình`, `Mô tả`, `Hạn hoàn thành`.
4. Nhập danh mục cọc/dầm vào tab `Danh mục` (đúng 7 cột như trên).
5. Chia sẻ Sheet: **Anyone with the link – Viewer** để dashboard đọc được qua gviz.
6. Lấy ID Sheet trên URL (`.../spreadsheets/d/<ID>/edit`) và mở:
   - Form: `https://minhthang294.github.io/dap-pd2-tien-do/nhap.html?sheet=<ID>`
   - Báo cáo: `https://minhthang294.github.io/dap-pd2-tien-do/index.html?sheet=<ID>`

Mỗi công trình dùng một Sheet và một bản deploy Apps Script riêng. Không sửa tay tab `Bảng tiến độ`.

## Chạy test bộ đọc tin

```
node test/parser.test.js
```

Test dùng `node:assert`, không cần cài thư viện. Nếu sửa `STAGES` trong `common.js` thì phải sửa giống hệt trong `apps-script/Code.gs`.
