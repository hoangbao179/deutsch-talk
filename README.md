# Deutsch Talk

Prototype web giao tiếp tiếng Đức theo lượt, dành cho demo nội bộ. Node.js 22+, Ollama/Qwen3 4B, faster-whisper CPU int8 và SpeechSynthesis tiếng Đức. Không cần database, không cần npm install. Không phải hệ thống realtime hay production.

## Windows / PowerShell

1. Cài Node.js 22+, Python 3.11 x64, Ollama, NVIDIA driver mới và ngrok từ trang chính thức.
2. Clone repo: `git clone -b dev https://github.com/hoangbao179/deutsch-talk.git` rồi `cd deutsch-talk`.
3. `ollama pull qwen3:4b`, chạy thử `ollama run qwen3:4b` rồi /bye. Giữ Ollama chạy nền, kiểm tra `ollama ps` trong lúc inference. Không public 11434.
4. `py -3.11 -m venv .venv` rồi ` .\.venv\Scripts\python.exe -m pip install -r requirements.txt` (bỏ khoảng trắng đầu lệnh nếu cần).
5. Terminal STT: `.\.venv\Scripts\python.exe stt.py`. Lần đầu tải model Whisper small đa ngôn ngữ; chờ dòng Whisper ready. Có thể đặt `$env:WHISPER_MODEL="base"` trước khi chạy để thử model nhẹ hơn.
6. Terminal web: `Copy-Item .env.example .env`; `notepad .env`; thay DEMO_PASSWORD bằng mật khẩu mạnh (ít nhất 12 ký tự, ASCII khuyến nghị). `npm run check`, `npm test`, `npm start`.
7. Mở http://localhost:3000, username demo, password trong .env. Cấp quyền mic, chọn thiết bị, nghe câu mở đầu, bắt đầu nói, kết thúc lượt. Có thể tắt tự gửi để sửa transcript. Nếu không có giọng Đức, cài giọng de-DE trong OS hoặc thử trình duyệt khác. Nút nghe lại dùng thao tác người dùng để phát khi autoplay bị chặn.
8. Chỉ sau khi local ổn: `ngrok config add-authtoken YOUR_TOKEN`, `ngrok http 3000`. Chia sẻ HTTPS URL và mật khẩu riêng cho người thử. Tắt tunnel bằng Ctrl+C khi xong. Không public 8001 hoặc 11434. Không commit .env hay token.

## Giới hạn và kiểm thử

- Mic sử dụng getUserMedia với deviceId exact và MediaRecorder. Audio tối đa 25 giây phía client, 3 MiB phía server, tối đa 30 giây sau decode. STT chạy CPU, LLM chạy GPU nếu Ollama nhận GPU.
- TTS dùng giọng de-DE của trình duyệt/OS, có thể sử dụng dịch vụ bên ngoài. Không khẳng định phát âm chuẩn; cần giáo viên kiểm tra. Không chấm phát âm, chỉ nhận xét văn bản STT.
- Lịch sử nằm trong tab; server không chủ động ghi audio/transcript xuống đĩa. Nhà cung cấp tunnel/trình duyệt có thể có logging; chỉ dùng dữ liệu demo.
- Basic auth, giới hạn 30 request/phút toàn server, một tác vụ AI tại một thời điểm, 429 khi bận. Chỉ dùng demo nhóm nhỏ, không mở cho 200 người.
- npm test dùng AI giả lập, không thay thế thử mic, GPU, TTS, ngrok trên Windows. Đo STT/LLM latency và output token/s; chưa đo thời gian đến lúc nghe âm thanh.
- Theo dõi `nvidia-smi -l 1`, `ollama ps`. RTX 5060 Ti có bản 8/16GB, cần kiểm tra VRAM thực tế. CPU và GPU load phải đo.
- Không lưu secrets vào Git; repo public. Không dùng dữ liệu học viên thật trước khi audit bảo mật/quyền riêng tư.

## Audit

Xem CODEX_AUDIT.md. Không tự deploy hoặc mở tunnel công khai khi audit.
