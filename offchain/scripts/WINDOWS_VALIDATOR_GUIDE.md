# AstroOracle — Hướng dẫn chạy Signer & Bolt WebSocket 24/7 trên Windows 11

Bộ script trong `offchain/scripts/` giúp máy tính Windows của bạn vận hành **AstroOracle Signer + Bolt WebSocket (`< 200ms`)** liên tục 24/7, tự khởi động lại khi lỗi hoặc khi máy bật lại, lưu khóa ký an toàn ngoài Git và kết nối ra web Vercel qua **Cloudflare Tunnel** (không cần mở port router hay IP tĩnh).

---

## Kiến trúc & Bảo mật khóa cục bộ

- **Không bao giờ đưa khóa vào Git hoặc truyền qua tham số dòng lệnh CLI:** toàn bộ seed Ed25519 được lưu tại `%LOCALAPPDATA%\AstroOracle\secrets\` (`C:\Users\<TenBan>\AppData\Local\AstroOracle\secrets\`).
- Thư mục `secrets\` và file `signer.seed`, `bolt.seeds`, `cloudflare.token` được khóa quyền NTFS (`icacls`), chỉ duy nhất tài khoản Windows của bạn và `SYSTEM` được đọc.
- `astro-signer.exe` đọc `-seed-file` qua biến môi trường `ASTRO_SIGNER_SEED_FILE`; `astro-bolt.exe` đọc `-seeds-file` qua `ASTRO_SIGNER_SEEDS_FILE`.

---

## Bước 1 — Build binary & Tạo khóa Signer cục bộ

Mở PowerShell tại `C:\Users\Hi\AstroOracle` và chạy:

```powershell
.\offchain\scripts\build-offchain.ps1
.\offchain\scripts\init-keys.ps1
```

- Lệnh trên sẽ tạo cặp khóa Ed25519 mới, lưu seed bí mật vào `%LOCALAPPDATA%\AstroOracle\secrets\signer.seed` (không in seed ra màn hình) và in ra **`PUBKEY_HEX`**.
- Kiểm tra lại `PUBKEY_HEX` bất kỳ lúc nào tại `%LOCALAPPDATA%\AstroOracle\secrets\signer.pub`.

> **Lưu ý về Bolt Quorum trên Onyx (`3-of-3`):** Mặc định `bolt.seeds` chứa seed cục bộ của máy bạn (rất tiện để test Bolt WS 1-of-1 ngay). Nếu bạn muốn các tick từ máy bạn gửi được trực tiếp lên contract Onyx yêu cầu 3 chữ ký, hãy thêm các seed signer tương ứng (mỗi dòng 1 chuỗi hex 64 ký tự) vào `%LOCALAPPDATA%\AstroOracle\secrets\bolt.seeds`.

---

## Bước 2 — Đăng ký Signer trên Onyx (Become a Signer)

1. Mở trang web AstroOracle → vào tab **Become a Signer**.
2. Dán chuỗi `PUBKEY_HEX` ở Bước 1, điền Moniker / Organization / Region / Infra Spec và bấm gửi giao dịch qua **Adena Wallet**.
3. Sau khi Admin phê duyệt và thêm khóa qua `oracle.AddSigner(pubKeyHex, label)`, máy bạn chính thức là Signer hợp lệ trong committee.

---

## Bước 3 — Bật chạy 24/7 & Auto-Restart trên Windows

Chạy lệnh sau (chỉ cần làm 1 lần):

```powershell
.\offchain\scripts\install-autostart.ps1 -DisableSleep
```

Script này sẽ:
- Tắt chế độ tự Sleep / Hibernate khi cắm điện AC (`-DisableSleep`).
- Đăng ký Windows Scheduled Task **`AstroOracle-Validator-24x7`** tự chạy ngầm khi đăng nhập Windows.
- Giám sát `astro-signer` (`127.0.0.1:8081`) và `astro-bolt` (`127.0.0.1:8090`) mỗi 5 giây: nếu tiến trình thoát hoặc `/health` lỗi liên tiếp sẽ tự khởi động lại với backoff `2s -> 5s -> 15s -> 30s`.

**Các lệnh quản lý hằng ngày:**

```powershell
# Xem trạng thái tiến trình, RAM, port /health, block & stream_seq mới nhất
.\offchain\scripts\status.ps1

# Dừng node tạm thời
.\offchain\scripts\stop.ps1

# Chạy kèm luôn astro-aggregator (cổng 8080) nếu muốn tự serve Pull-API
.\offchain\scripts\install-autostart.ps1 -Mode all -DisableSleep

# Gỡ Scheduled Task hoàn toàn
.\offchain\scripts\install-autostart.ps1 -Uninstall
```

> **Mẹo chống Windows Update tự reboot ban đêm:** Mở *Windows Settings → Windows Update → Advanced options → Active hours* và đặt khung giờ hoạt động, đồng thời bật *Restart as soon as possible = Off*.

---

## Bước 4 — Cài & Nối Cloudflare Tunnel (HTTPS + WSS miễn phí)

### Cài `cloudflared` (1 lần)
```powershell
winget install --id Cloudflare.cloudflared -e
```
*(Đóng và mở lại PowerShell sau khi cài để nhận lệnh `cloudflared`.)*

### Cách A: Test nhanh ngay trong 30 giây (Quick Tunnel)
```powershell
.\offchain\scripts\start-tunnel.ps1 -Quick
```
Cloudflare sẽ cấp ngay một URL dạng `https://xxxx-yyyy.trycloudflare.com`:
- Dán `wss://xxxx-yyyy.trycloudflare.com/v1/bolt/ws` vào ô **Custom WS Endpoint** trong trang **Bolt Streams** (chế độ **Go WS**) để test streaming `< 200ms` ngay lập tức.

### Cách B: Chạy cố định 24/7 bằng tên miền riêng (Khuyên dùng cho Production)
1. Vào **Cloudflare Zero Trust → Networks → Tunnels → Create a tunnel**.
2. Chọn loại **Cloudflared**, đặt tên `astrooracle-win-node` và copy **Tunnel Token**.
3. Lưu token an toàn vào file được khóa ACL (không lộ trên terminal):
   ```powershell
   .\offchain\scripts\start-tunnel.ps1 -SaveToken
   ```
4. Trong mục **Public Hostname** trên Cloudflare Dashboard, thêm rule:
   - Subdomain: `bolt` (ví dụ `bolt.yourdomain.com`) → Type: `HTTP` → URL: `127.0.0.1:8090`
   - *(Tùy chọn)* Subdomain: `pull` (`pull.yourdomain.com`) → Type: `HTTP` → URL: `127.0.0.1:8080`
5. Kích hoạt supervisor chạy kèm cả Tunnel 24/7:
   ```powershell
   .\offchain\scripts\install-autostart.ps1 -WithTunnel -DisableSleep
   ```

---

## Bước 5 — Kết nối Cloudflare Tunnel vào Web Vercel

1. Mở **Vercel Dashboard → Project AstroOracle → Settings → Environment Variables**.
2. Thêm biến môi trường:
   - `VITE_BOLT_URL` = `https://bolt.yourdomain.com` *(không có dấu `/` ở cuối)*
   - *(Tùy chọn nếu bạn chạy `-Mode all`)* `VITE_AGGREGATOR_URL` = `https://pull.yourdomain.com`
3. Vào tab **Deployments → Redeploy** để Vite đóng gói biến `VITE_BOLT_URL` mới.
4. Khi truy cập web:
   - Trang **Bolt Streams** sẽ tự chuyển mặc định sang **Go WS** kết nối `wss://bolt.yourdomain.com/v1/bolt/ws` với độ trễ `< 200ms`.
   - Nếu bạn tạm tắt máy tính, chỉ cần bấm chuyển chế độ **Vercel SSE** trên UI (hoặc bỏ `VITE_BOLT_URL` trên Vercel) là hệ thống lại fallback về `/api/bolt` bình thường.
