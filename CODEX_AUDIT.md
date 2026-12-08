# Codex audit prompt

Audit toàn bộ repository deutsch-talk branch dev như senior Node.js + AI integration engineer. Đây là prototype Windows Ryzen 5 7500F / 32GB RAM / RTX 5060 Ti chưa biết VRAM 8/16GB. Không chuyển framework, không thêm database, không train model, không sửa GEM JIRA.

Mục tiêu: hội thoại tiếng Đức A1/A2/B1 theo lượt, chọn microphone thực sự, xin quyền, thu âm đúng mic, STT faster-whisper CPU, Qwen3 4B Ollama local, TTS de-DE trình duyệt; hiển thị transcript của người dùng, câu sửa, feedback tiếng Việt và câu AI nói. Có text fallback, nghe lại, dừng giọng, reset.

1. Đọc toàn bộ code và README. Chạy npm run check, npm test, python -m py_compile stt.py. Ghi rõ cái gì chạy thật, cái gì mock hoặc chưa chạy.
2. Audit microphone: permission denied, deviceId exact, MediaRecorder MIME Chrome/Edge/Safari, giới hạn 25s, cleanup tracks khi lỗi/hủy/đổi thiết bị, chống AI tự nghe tiếng loa, race onstop/onerror, double click, auto send, transcript editable, mất kết nối.
3. Audit API: schema JSON của Ollama, think:false, timeout/abort, output validation, history/context, HTTP auth, XSS, CSP, CSRF, secrets, 429, body/audio limits, decoded-duration/memory DoS, upstream cancellation và không log nội dung. Chỉ loopback 31789/8001/11434; chỉ tunnel web khi người dùng tự yêu cầu.
4. Audit TTS: lựa chọn voice tiếng Đức, thiếu giọng, autoplay failure, mobile, replay, feedback tiếng Việt không đọc bằng giọng Đức. Không gọi STT transcript là đánh giá phát âm.
5. Thêm regression tests cho validation, malformed model JSON, timeout, concurrent request, oversize và error paths. Kiểm tra README PowerShell từng lệnh, đường dẫn và port. Nếu có GPU/model thực tế, kiểm tra thủ công và ghi latency STT, LLM, end-to-end first audio; không bịa benchmark.
6. Sửa lỗi P0/P1 trong phạm vi prototype; giữ kiến trúc đơn giản. Không cài dependencies hoặc download model lớn mà không báo người dùng; không chạy ngrok, không gửi audio ra ngoài, không push/merge tự động.
7. Báo cáo findings theo P0/P1/P2, file:line, cách tái hiện, thay đổi, test result, residual risk, checklist chạy Windows. Không tuyên bố đủ tải 100–200 học viên nếu chưa load test.

Bổ sung: UI hỗ trợ hai ngôn ngữ hội thoại de/en; kiểm tra chọn ngôn ngữ xuyên suốt STT, prompt, TTS và reset history khi đổi ngôn ngữ. Nhận xét ngữ pháp luôn bằng tiếng Việt.
