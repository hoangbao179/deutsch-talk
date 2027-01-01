# Lingua Talk

AI hội thoại local để người dùng tự luyện giao tiếp và nâng cao trình độ ngoại ngữ (từ người mới học đến giáo viên tiếng Anh tự trau dồi năng lực sử dụng ngôn ngữ, không đóng vai học sinh để tập giảng dạy). Ưu tiên English, duy trì Deutsch. UI tiếng Việt, responsive desktop và mobile.

## Kiến trúc
- Gateway Node.js trong `server.mjs` phục vụ file theo allowlist, kiểm soát upload, timeout và hàng đợi đơn luồng riêng cho từng dịch vụ (STT, LLM, TTS). `providers.mjs` chọn Ollama hoặc LM Studio. `prompts.mjs` tạo yêu cầu hội thoại.
- `stt.py` chạy Whisper (tự giải phóng khỏi bộ nhớ khi rảnh theo TTL), `tts.py` chạy Kokoro ONNX. `pronunciation.mjs` nối tới service CPU tùy chọn trong `pronunciation/` có worker riêng và chỉ dùng local.
- Vanilla JS tải theo thứ tự trong `public/index.html`. `catalog.js` chứa tình huống, `conversation.js` chứa quy tắc học và kết thúc lượt. `experience.js` quản lý thiết lập, VAD WebAssembly, review, undo và rảnh tay.
- `audio-core.js` xử lý PCM/WAV, `pcm-worklet.js` lấy mẫu trên audio thread, `mic-check.js` phục vụ trang kiểm tra mic. `app.js` điều phối lượt, ghi âm và TTS. `player.js` quản lý phát, cache mẫu, đối chiếu và menu. `voice-library.js` chọn giọng, `pronunciation.js` quản lý luyện đọc và kết quả, `session-tools.js` tổng hợp phiếu ôn tập phiên từ RAM.
- Tách chức năng mới khỏi app.js. Giữ tương thích API, dùng lại pipeline audio, tránh framework nặng, không hardcode secret hoặc model triển khai. Dọn timer, track, URL và request khi hủy hay đổi phiên.

## Giới hạn
- Chỉ phát một nguồn, tránh feedback khi mic mở. Tạm dừng Hands-free an toàn, không tự bật lại. Giữ bản thu hợp lệ, transcript và lịch sử khi nghe đối chiếu hoặc chấm. Kiểm thử VAD, mốc 2,5 giây, review và undo.
- Chỉ chấm từ âm thanh. Không suy điểm từ transcript hay LLM. Chỉ giữ bản thu và kết quả cá nhân trong RAM. Không ghi vào DB, log, Git hoặc localStorage.
- Giữ ECO và BALANCED. Chỉ nạp một LLM, tránh tải model lớn ngoài yêu cầu. Bind AI service trên loopback. Giữ ngrok nguyên trạng ngoài phạm vi việc được giao. Kiểm tra quyền dùng code và weights trước khi mở dịch vụ qua mạng.

## Chạy và kiểm thử trên Windows
- `npm run setup`, `npm run dev`, `npm run health`, `npm run stop`. Lab tùy chọn theo GUIDE-V2.3.md.
- `npm run check`, `npm test`, `npm run benchmark`, `npm run ai:release`.
- Từ gốc repo chạy `.venv\Scripts\python.exe test/stt_test.py`, `.runtime\tts-env\Scripts\python.exe test/tts_test.py`, `.runtime\pron\Scripts\python.exe -m unittest discover -s pronunciation`.
- Với dịch vụ và fixture theo scripts/FIXTURE.md, chạy `.venv\Scripts\python.exe test/audio_pipeline.py` và `node --env-file=.env scripts/integration.mjs`. Tách các đợt POST ít nhất một phút. Xem GUIDE-V2.3.md cho Chrome và benchmark Lab.

## Git và vận hành
- Chỉ sử dụng working directory chính của repository (`D:\Code\deutsch-talk`). Tất cả startup scripts sử dụng project root hiện tại.
- Không tự tạo `git worktree` mới nếu người dùng không yêu cầu rõ ràng; không tạo worktree bên trong `.runtime`.
- Khi phát triển tính năng mới, tạo và checkout branch bằng Git trong thư mục hiện tại. Không tự chuyển branch khi có thay đổi chưa commit có nguy cơ bị ghi đè.
- Kiểm tra status, branch, worktree, listener và source thực tế trước khi sửa hoặc restart. Bảo toàn thay đổi local. Không commit `.env`, runtime, model, audio hoặc log. Chỉ commit, push, restart theo yêu cầu.
- Xác minh root, PID, executable và thời điểm khởi động qua `scripts/common.ps1` trước khi dừng. Không kill hàng loạt Python hoặc Node. Sau restart đối chiếu localhost và ngrok với version, health và file vừa triển khai.
