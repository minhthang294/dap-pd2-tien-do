# Spec: form nhập tiến độ → Google Sheet → dashboard

Trang tĩnh trên GitHub Pages, không build, không thư viện ngoài. Dùng chung `common.js` (đã có: STAGES, gviz, loadAll, derive, parseMessage).

## Luồng
Điện thoại mở `nhap.html?sheet=<ID>` → gõ tin tự nhiên → xem trước → Lưu → POST tới Apps Script (URL lấy từ tab `Cấu hình`) → ghi tab `Nhật ký` (+ `Danh mục` nếu có mã mới) → dựng lại tab `Bảng tiến độ` → `index.html?sheet=<ID>` đọc qua gviz.
Mỗi công trình một Google Sheet cùng mẫu; `?sheet=` chọn công trình, mặc định là PD2 (`DEFAULT_SHEET` trong common.js).
Nội bộ, không cần bảo mật/đăng nhập. Chỉ 1 người nhập 1 lúc.

## Cấu trúc Google Sheet (mẫu)
- `Cấu hình`: cột A khóa, B giá trị. Khóa: `Tên công trình`, `Mô tả`, `Link Apps Script`, `Hạn hoàn thành` (2026-12-31).
- `Danh mục`: Mã | Loại (Cọc/Dầm) | Nhóm | t (cm) | Khu vực | Nguồn (Thiết kế / Phát sinh ngoài thiết kế) | Ghi chú
- `Nhật ký` (mỗi dòng = 1 mã × 1 công tác × 1 trạng thái):
  A ID lần nhập | B Thời điểm nhập | C Ngày (yyyy-mm-dd) | D Mã | E Loại | F Mã CT | G Công tác | H Trạng thái (Bắt đầu / Xong / Nghiệm thu) | I Số BBNT | J Người nhập | K Ghi chú | L Hủy ("Đã hủy" = bỏ qua)
- `Bảng tiến độ`: do Apps Script dựng lại sau mỗi lần ghi. Mã, Loại, Nhóm, Khu vực, Nguồn, Công tác hiện tại, rồi mỗi công tác 3 cột: BĐ, Xong, BBNT.
- Tab cũ `Tiến độ`, `Tổng hợp` giữ nguyên, không đụng.

## Công tác (xem STAGES trong common.js; Code.gs phải giữ bản sao giống hệt)
Cọc: Đục BT+tẩy gỉ+vệ sinh → Lăn keo epoxy, xoa cát → Bọc vỏ → Đổ vữa (khác ngày với bọc vỏ) → Trám vá cổ cọc → Dán sợi carbon → Sơn UV (đợi sợi khô).
Dầm: Đục BT, xử lý cốt thép → Quét keo epoxy liên kết → Lắp ván khuôn, hệ đỡ → Bơm vữa → Tháo ván khuôn, trám vá lỗ vữa → Mài vệ sinh trước dán sợi → Dán sợi → Quét epoxy bảo vệ → Sơn UV.
Bỏ qua: Composite đục hà, đà giáo, nghiệm thu vật tư.
Mỗi công tác có ngày bắt đầu và ngày xong. "Xong" mà chưa có "Bắt đầu" thì BĐ = ngày xong.
Nghiệm thu: theo công tác, nhiều cọc/dầm một biên bản → mỗi mã một dòng trạng thái "Nghiệm thu" + Số BBNT.

## Bộ đọc tin (parseMessage) — ví dụ phải đúng
- `đục I49, 51, 55` → I49, I51, I55 DUC Xong
- `bọc vỏ F54 F55, đổ vữa G50` → BOCVO F54,F55; VUA G50
- `đục, lăn keo I49` → I49 DUC + EPOXY
- `bắt đầu dán sợi I49` → DANSOI Bắt đầu
- `ngày 28/11 trám vá H53` → ngày 2026-11-28
- `đục dầm F66-67` → dầm F-66-67 (so khớp bỏ dấu gạch); `dầm A-B-153` → A-B-153
- `trám vá dầm F-66-67` → THAOVK (dầm), `trám vá I49` → TRAMVA (cọc)
- `lăn sơn UV I49` → chỉ UV, không ra EPOXY
- `nghiệm thu bọc vỏ NT-31 F54, F55` → Nghiệm thu, bbnt NT-31
- `đục hàng I đến I88` → mọi cọc hàng I số ≤ 88 chưa xong DUC
- Mã ngoài danh mục (`đục F99`) → known=false; form phải hỏi xác nhận (có thể gõ nhầm), xác nhận rồi mới lưu như phát sinh.
- Viết mã trước công tác → cảnh báo.

## Form `nhap.html` (ưu tiên điện thoại, bấm ngón cái)
1. Người nhập (nhớ localStorage), Ngày (mặc định hôm nay; tin có ngày thì lấy ngày trong tin).
2. Ô gõ tin lớn + gợi ý cú pháp; đọc lại khi gõ.
3. Xem trước nhóm theo công tác: tên công tác, chip mã, nút đổi Bắt đầu/Xong mỗi nhóm, cảnh báo vàng (đã xong rồi, chưa xong bước trước), mã lạ màu cam kèm hộp chọn "Đúng mã này, thêm làm phát sinh" (bỏ chọn = không lưu). Bấm chip để bỏ mã.
4. Nút Lưu lớn: "Lưu 12 dòng". Gửi `fetch(api,{method:'POST',body:JSON.stringify(req)})` không đặt Content-Type (tránh preflight CORS). ID lần nhập do client tạo (chống gửi trùng).
5. Mất mạng: đưa vào hàng đợi localStorage, tự gửi lại khi `online`/mở trang; hiện "N lần chờ gửi".
6. 5 lần nhập gần nhất (đọc Nhật ký, gộp theo ID) với nút Hủy (POST action undo).
7. Link sang dashboard. Nếu `Cấu hình` chưa có `Link Apps Script` → báo rõ cần deploy.

Request: `{action:'add', id, nguoi, ghichu, rows:[{ngay,ma,loai,ct,ten,tt,bbnt}], newItems:[{ma,loai}]}` hoặc `{action:'undo', id}`. Trả `{ok:true}` / `{ok:false,error}`.

## Apps Script `apps-script/Code.gs`
doPost: LockService; kiểm tra đầu vào (tt hợp lệ, ct thuộc STAGES[loai], ngày yyyy-mm-dd, mã /^[A-K][A-K0-9-]{1,12}$/, tối đa 500 dòng); trùng ID → ok, dup; thêm mã mới vào Danh mục (Nhóm "Không phân nhóm", Nguồn "Phát sinh ngoài thiết kế", Khu vực: A–E = Bunke, còn lại Cầu chính); ghi Nhật ký; undo = đánh "Đã hủy" cột L; luôn rebuild Bảng tiến độ. Hàm `setup()` tạo các tab/tiêu đề nếu thiếu (dùng cho công trình mới). README hướng dẫn deploy (Web app, Execute as me, Anyone).

## Dashboard `index.html`
Đọc loadAll + derive. Giữ phong cách hiện có. Nội dung:
- Tiêu đề/mô tả từ Cấu hình; nút "Nhập tiến độ", "Tải Excel" (`/export?format=xlsx`).
- KPI cọc thiết kế, dầm, cọc phát sinh tách riêng; tiến độ tính trên cọc thiết kế.
- Thanh tiến độ từng công tác: cọc thiết kế, dầm, cọc phát sinh (xong / đang làm).
- Thanh theo nhóm (Nhóm I–III) chia theo công tác hiện tại.
- Sơ đồ mặt bằng (giữ hàm vẽ hiện có), màu = công tác hiện tại, thang một màu xanh nhạt→đậm (#e2e8f0 chưa làm, #84b9f3,#6aabf1,#519ced,#338ced,#2370cd,#1757ac,#0e3d7e), chữ tối trên 3 ô nhạt nhất; chú thích luôn có.
- Bảng nhiệt "sản lượng theo ngày": hàng = công tác, cột = 14 ngày gần nhất, ô = số mã xong; hover hiện danh sách mã.
- Đang làm dở (BĐ chưa xong) và Thi công xong chưa nghiệm thu, theo công tác.
- Bảng chi tiết có lọc (mã, loại, khu vực, nhóm, công tác hiện tại).
- Không đọc được sheet → `data/snapshot.json` (cùng dạng loadAll) + badge cảnh báo.
- Hạn hoàn thành (31/12) chưa làm, để sau.

## Chế độ Sơ đồ trong `nhap.html` (tab mặc định; tab còn lại là "Gõ tin")
Dùng chung xem trước / Lưu / hàng đợi / Hủy với chế độ Gõ tin; không sửa Apps Script.
1. Chọn **công tác trước** (nút lớn theo STAGES; nút gạt Cọc / Dầm). Nhớ công tác lần trước (localStorage).
2. Điện thoại (màn hình hẹp, vd < 768px): sơ đồ **xoay dọc**: trục chạy từ trên xuống, hàng thành cột (F–K; Bunke A–E). Tab đoạn: Trục 49–72 | 73–96 | Bunke. Ô ≥ 44px để bấm ngón cái.
   Máy tính (màn hình rộng): sơ đồ **dàn ngang** như dashboard (trục ngang, hàng F–K từ trên xuống), hiện đủ các đoạn không cần tab; cùng cách chọn và màu.
   Màu = công tác hiện tại (cùng thang với dashboard). Mã đủ điều kiện (bước trước đã xong, bước này chưa xong) sáng; còn lại mờ nhưng vẫn chọn được, kèm cảnh báo vàng.
3. Chạm để chọn/bỏ (nhiều mã). Chạm tên hàng / số trục để chọn cả dãy (chỉ mã đủ điều kiện). Nút "Bỏ chọn hết". Nhấn giữ một mã → xem bước hiện tại, ngày, BBNT.
4. Dầm vẽ là thanh nối giữa 2 vị trí cọc (F-66-67: hàng F, trục 66–67; A-B-153: trục 153, hàng A–B); chỉ chạm được khi gạt sang Dầm.
5. Vị trí trục×hàng chưa có trong danh mục vẽ chấm mờ; chạm → hỏi xác nhận "Thêm cọc phát sinh <mã>?" → đi vào newItems như chế độ Gõ tin.
6. Ngày (mặc định hôm nay), trạng thái: Đang làm (Bắt đầu) / Xong / Nghiệm thu (+ ô Số BBNT dùng chung cho cả nhóm).
7. Thanh dưới cố định: "Đã chọn N · Lưu N dòng".
