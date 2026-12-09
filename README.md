# Deutsch Talk

Prototype luyện hội thoại tiếng Đức hoặc tiếng Anh theo lượt: microphone → faster-whisper Small CPU INT8 → Qwen3 4B qua Ollama/GPU → SpeechSynthesis theo ngôn ngữ đã chọn. Frontend HTML/CSS/JavaScript, backend Node.js, không database và không cần npm install.

## Chạy trên Windows

Trong VS Code, mở thư mục dự án rồi mở Terminal. Lần đầu chạy `npm run setup` để cài dependencies và tải model. Những lần sau chỉ cần:

```powershell
npm run dev
```

Lệnh này tự khởi động Ollama nếu chưa chạy, Whisper và web, rồi mở trình duyệt tại http://localhost:31789. Không cần mở Ollama thủ công. Các dịch vụ chạy nền; dùng `npm run stop` để dừng, `npm run health` để kiểm tra. `npm start` chỉ chạy web Node.js, dành cho trường hợp đã tự khởi động các dịch vụ AI.

Cần Node.js 22+, Git và PowerShell. `setup.ps1` có thể cài Python 3.11/Ollama bằng WinGet nếu thiếu; không thay đổi driver, firewall hay BIOS. Nguồn chính thức: [Python](https://www.python.org/downloads/release/python-3119/), [Ollama](https://ollama.com/download/windows), [ngrok](https://ngrok.com/download/windows).

```powershell
git clone -b dev https://github.com/hoangbao179/deutsch-talk.git
cd deutsch-talk
.\scripts\setup.ps1
.\scripts\start.ps1
```

Lần đầu tải Qwen3 4B (~2,5 GB) và faster-whisper Small. Cần ít nhất 8 GB ổ trống, Internet cho cài đặt/tải model. Setup có thể chạy lại; model và venv đã có được tái sử dụng. Nếu Windows chặn script, chạy bằng PowerShell với `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1` (chỉ áp dụng cho process đó), tương tự với start.

Mở [http://localhost:31789](http://localhost:31789), không cần đăng nhập. Giữ `.env` ở local, không đưa lên Git. Cấu hình có sẵn được giữ nguyên. Start nạp model/warm-up trước khi báo sẵn sàng; không mở ngrok.

```powershell
.\scripts\health.ps1
.\scripts\stop.ps1
.\scripts\start.ps1 -OpenBrowser
```

Log và PID nằm trong `.runtime/` (Git ignore). Stop chỉ dừng PID do script tạo, kiểm tra đường dẫn executable và thời điểm tạo; Ollama đã chạy từ trước vẫn tiếp tục chạy. Khi startup lỗi, đọc `.runtime/*.err.log`, chạy stop rồi start lại. Mặc định các port 31789/8001/11434 chỉ bind loopback; script không chiếm port đã thuộc service khác.

## Kiểm tra mic trước (3 bước)

Mở [Test microphone local](http://localhost:31789/mic-test), hoặc thêm `/mic-test` vào **link ngrok hiện có**. Có thể mở từ Settings → Test microphone.

1. Nhấn **Cấp quyền / làm mới mic**.
2. Chọn **microphone cụ thể**, nhấn **Thu thử 5 giây** và nói một câu bình thường.
3. Nhấn **Nghe lại**. Player được đặt `muted=false`, `volume=1`; kiểm tra thực sự nghe thấy giọng của bạn.

Bài test chỉ dùng getUserMedia → MediaRecorder → Blob → audio player trong tab. Không có Whisper, Qwen, SpeechSynthesis hoặc VAD và không upload bản thu. Mặc định echo cancellation/noise suppression/auto gain **tắt riêng trong test**; có checkbox bật để so sánh hai lần thu. Màn hình hiện tên track thực, waveform/mức đầu vào, track settings, stream identity và số đo PCM của từng channel sau khi giải mã toàn bộ bản thu trong trình duyệt.

Meter và recorder độc lập: nếu AudioContext suspended hoặc meter lỗi, MediaRecorder vẫn thu trực tiếp từ MediaStream. Không giải phóng tracks cho đến sau dataavailable/onstop. Timer 5 giây không phụ thuộc meter. Bản thu có dung lượng vẫn có thể là PCM im lặng; chỉ đánh dấu có giọng khi chính người dùng nghe được. PCM khác 0 cũng có thể chỉ là nhiễu hoặc DC offset.

Nếu nghe im lặng: xem mic thực dùng, track enabled/muted/readyState, PCM RMS/peak/channel. Nếu PCM hoàn toàn 0, kiểm tra đúng input / mute / mức input thiết bị. Nếu PCM có tín hiệu nhưng loa im lặng, kiểm tra tab mute / loa / tai nghe / volume hệ điều hành. Thử so sánh xử lý âm thanh tắt/bật. Localhost và ngrok có quyền và device IDs riêng theo origin; không coi việc ID khác nhau giữa hai origin là lỗi capture.

## Nói chuyện với AI

Mở [Deutsch Talk local](http://localhost:31789), hoặc dùng link ngrok đang chạy. Chọn **Đức / Anh** rồi thử:

1. Nhấn **microphone lớn** lần đầu và nói.
2. Nhấn **microphone lớn** lần nữa để kết thúc. Audio player xuất hiện ngay trong bubble của bạn; nhấn Play để nghe bản thu.
3. Whisper tự nhận diện và đặt transcript dưới player; Qwen trả lời rồi SpeechSynthesis phát giọng AI. Hệ thống chờ bạn nhấn mic cho lượt kế tiếp.

Auto Conversation, VAD và phát hiện khoảng lặng đã tắt trong luồng chính. Giới hạn an toàn mỗi bản thu là 25 giây. Không cần bấm gửi Whisper hoặc transcript. Dòng nhỏ dưới mic nhắc **Nhấn lại để dừng nói** khi đang thu. **Nhập text** mở ô nhập dự phòng; Settings có **Hủy xử lý hiện tại · giữ bản thu** nếu cần hủy request hoặc dừng giọng AI.

Màn hình chính chỉ có chat, ngôn ngữ, trạng thái, waveform và các nút chính. Sửa ngữ pháp ngắn được đặt dưới câu AI khi model thực sự đề xuất thay đổi; câu không đổi không có một bubble nhận xét riêng. Transcript gốc vẫn được giữ trong chat; nếu chỉnh sửa/gửi lại bằng text thì đó là một bubble mới.

AI trả lời câu hỏi của người dùng trước, phản hồi nội dung khi người dùng chia sẻ và chỉ hỏi tiếp khi phù hợp. Không bắt buộc kết thúc mỗi lượt bằng câu hỏi. Tên trợ lý là Deutsch Talk; tên/thông tin người dùng được lấy từ lịch sử hiện tại. Đây là hướng dẫn cho model, không bảo đảm mọi câu trả lời đều đúng ngữ cảnh.

**Settings** chứa mic, cấp quyền, test 5 giây, trình độ, voice và hội thoại mới. Thông số kỹ thuật và tùy chọn xử lý âm thanh nằm trong mục thu gọn. Mỗi lượt có player riêng và nút **Nhận diện lại** dùng đúng Blob gốc. Lỗi Whisper, timeout hoặc Qwen không xóa audio; lỗi hiện dưới bản thu tương ứng.

Nếu Qwen trả JSON sai cấu trúc, backend tự thử thêm một lần với cùng transcript/lịch sử, trong timeout chung. Nếu AI vẫn lỗi, bubble giữ transcript và hiện **Thử lại AI**, chỉ gửi lại text cho Qwen, không chạy Whisper lại. Lỗi nhận diện và lỗi AI trả lời có nhãn riêng; audio luôn được giữ.

MediaRecorder dùng trực tiếp stream của microphone đã chọn. Sau stop, chờ final dataavailable và onstop, tạo Blob/player rồi mới giải phóng tracks và gửi Whisper. Meter/waveform không quyết định khi nào dừng; meter lỗi không chặn recorder. Tab bị ẩn dừng và giữ bản thu. Voice thiếu/autoplay lỗi được báo ở câu AI; có nút nghe lại.

Nếu Giọng đọc trống trong Chrome: app chờ tối đa 2 giây cho danh sách giọng tải và có nút **Làm mới giọng đọc** trong Settings. Thông báo phân biệt trình duyệt chưa cung cấp giọng nào với thiếu riêng English/German; lỗi phát có mã cụ thể như `not-allowed`. Không tự đổi sang giọng sai ngôn ngữ. Nếu sau làm mới vẫn không có giọng, cần kiểm tra giọng của hệ điều hành/trình duyệt hoặc dùng trình duyệt đã đọc được; app không cài giọng/model mới.

### Debug khi capture đã có giọng

Trong Settings/Debug có device ID, track enabled/muted/readyState, dung lượng/thời lượng bản thu, RMS/peak và metadata PCM từ Whisper. Bản thu PCM im lặng hoàn toàn bị báo `SILENT_AUDIO`; Blob có bytes hoặc PCM khác 0 chưa chứng minh có giọng người dùng. VAD mặc định tắt tại Node và Whisper. Ngôn ngữ English truyền `language=en`, German truyền `language=de`; Whisper transcribe không dịch.

Không gửi từng MediaRecorder chunk cho Whisper. Mỗi bản thu/Blob URL được giữ riêng trong bộ nhớ tab kể cả khi ghi lượt mới hoặc đổi ngôn ngữ. Chỉ giải phóng URL khi xóa hội thoại hoặc rời trang; không lưu audio xuống ổ đĩa/database. Giọng OS/browser có thể là voice online; STT và LLM vẫn local.

## Cấu hình

`.env.example` liệt kê toàn bộ biến được hỗ trợ. `.env` không bị ghi đè khi chạy lại setup.

| Biến | Mặc định / ý nghĩa |
| --- | --- |
| PORT | 31789, web bind 127.0.0.1 |
| OLLAMA_MODEL | qwen3:4b |
| OLLAMA_URL | http://127.0.0.1:11434, bắt buộc loopback HTTP |
| STT_URL | http://127.0.0.1:8001, bắt buộc loopback HTTP |
| WHISPER_MODEL | small hoặc base; CPU/int8, 4 thread, beam 1, VAD tắt mặc định, language de/en theo lựa chọn hội thoại |
| AI_TIMEOUT_MS | 60000, gồm thời gian chờ queue + nhận body + upstream |
| AI_MAX_CONTEXT | 2048, cấu hình Ollama num_ctx, lịch sử tối đa 6 lượt và giới hạn ký tự |
| AI_MAX_OUTPUT_TOKENS | 256 |
| AI_QUEUE_MAX | 10 request chờ, một tác vụ AI đang chạy |
| AI_RATE_LIMIT | 30 POST/phút trên toàn ứng dụng, gồm cả STT và chat |

Không thêm AI_PARALLEL hoặc WHISPER_DEVICE/COMPUTE_TYPE vì prototype cố định một tác vụ AI và Whisper CPU INT8. URL upstream có thể đổi trong Node; script Windows khởi động Whisper/Ollama ở port mặc định 8001/11434. Đổi endpoint trong cấu hình nghĩa là phải tự vận hành service loopback tương ứng. Health xác nhận kết nối và model hiện diện; không chứng nhận chất lượng câu trả lời hoặc microphone.

## Kiểm thử

```powershell
npm run check
npm test
.\.venv\Scripts\python.exe -m py_compile stt.py
.\.venv\Scripts\python.exe test/stt_test.py
.\.venv\Scripts\python.exe test/audio_pipeline.py
.\scripts\benchmark.ps1
```

- `npm test`: mock backend/Ollama/STT và browser audio APIs; kiểm tra validation, timeout, queue, truy cập không login, ngôn ngữ, thu hai lần nhấn, player trước upload, giữ nhiều bản thu qua lỗi/dừng, TTS, test mic độc lập và cleanup. Không chứng nhận microphone vật lý.
- Python unit test: decoder audio thật, stats RMS/peak/duration, WAV hợp lệ, audio lỗi và vượt 30 giây; nạp model đã cache. `test/audio_pipeline.py` cần web/STT/Ollama đang chạy và hai fixture theo scripts/FIXTURE.md; kiểm tra Đức/Anh, WebM/Opus, MP4/AAC, silence/noise, debug VAD và STT → LLM. Codec test được chuyển mã trong RAM; không thu mic. Kết quả chỉ của mẫu public/synthetic nằm trong .runtime/audio-pipeline-results.json.
- Benchmark: API Ollama thật, lần lượt 1/2/5/10 request, lưu `benchmark-results.json` (ignored). p50/p95 dùng nearest rank trên từng batch nhỏ, gồm cả thời gian queue; đây là benchmark ứng dụng với AI chạy tuần tự, chưa đo giới hạn GPU. Rate limit dùng chung; đợi cửa sổ 60 giây nếu vừa gửi nhiều request.
- Integration Đức/Anh: sau khi có hai fixture trong `.runtime/` theo [scripts/FIXTURE.md](scripts/FIXTURE.md), chạy `node --env-file=.env scripts/integration.mjs`. Kiểm tra A1/A2/B1, JSON, một số correction, prompt injection mẫu, audio Đức thật và STT → LLM. Kết quả lưu `integration-results.json` (ignored).

Xem [AUDIT_REPORT.md](AUDIT_REPORT.md) để biết số đo và giới hạn đã kiểm chứng. Mic thật, loa/TTS thực tế, Chrome/Edge/Android/iOS và tunnel cần kiểm thử trên thiết bị; mock không chứng minh tương thích trình duyệt.

## Public bằng ngrok

Website hiện không yêu cầu đăng nhập theo yêu cầu chủ máy. Mở localhost hoặc link ngrok hiện có là vào thẳng; các biến DEMO_PASSWORD/ALLOW_WEAK_DEMO_PASSWORD cũ trong .env không còn được sử dụng. Không thay .env khi nâng cấp.

Cài ngrok từ nguồn chính thức nếu thiếu. Lấy token tại [ngrok dashboard](https://dashboard.ngrok.com/get-started/your-authtoken), nhập lệnh `ngrok config add-authtoken <token>` trong terminal riêng. Không gửi token vào chat/log/repository.

```powershell
.\scripts\tunnel.ps1
```

Script kiểm tra health và ngrok config rồi chỉ tunnel web; nhấn Ctrl+C để đóng. Không tunnel Whisper/Ollama. Dùng URL HTTPS ngrok; không có hộp thoại đăng nhập.

## Giới hạn

Dành cho demo nhóm nhỏ. Audio upload tối đa 3 MiB, client thu tối đa 25 giây, decoder dừng ở 30 giây. Giới hạn queue/rate dùng chung giữa người thử, không phải quota từng người. Timeout hủy HTTP tới upstream; inference native Whisper đã bắt đầu có thể tiếp tục tới khi hoàn tất. Lịch sử chỉ ở RAM/tab, không có tài khoản cá nhân hay lưu hội thoại.

Prompt và schema giảm lỗi nhưng không bảo đảm AI luôn sửa đúng, không bị prompt injection hay dùng ngữ pháp Đức hoàn hảo. Không dùng như chấm thi tự động. Số đo mẫu ngắn không chứng minh phục vụ 100–200 người. Đánh giá nhận tiếng Đức giọng Việt cần audio thực tế và người đánh giá. Piper local có thể được cân nhắc sau nếu SpeechSynthesis không ổn định.

`stop.ps1` dừng cả tunnel do project khởi động.

Tài liệu triển khai: [MediaRecorder stop/dataavailable](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop), [AudioWorkletNode](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode/AudioWorkletNode), [faster-whisper VAD](https://github.com/SYSTRAN/faster-whisper#vad-filter).

Trang mic độc lập dùng [MediaRecorder.stream](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stream) để đối chiếu đúng MediaStream và [decodeAudioData](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData) để đo PCM trong RAM; volume/muted của player được đặt lại khi phát.
