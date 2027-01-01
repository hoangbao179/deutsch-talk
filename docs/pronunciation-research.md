# Đánh giá phát âm V2.3.1

## Lựa chọn và quyền sử dụng

Đã đọc README, source, license và mô tả mô hình của ba dự án. Đây là ghi chú kỹ thuật cho thử nghiệm nội bộ, chưa có kết luận về quyền triển khai thương mại.

| Dự án | API, dữ liệu và tài nguyên | Quyết định |
|---|---|---|
| [OpenPronounce](https://github.com/OpenPronounce/OpenPronounce/tree/d1be23a959205150433f8282983b7251fa62c9ec) 1.1.0 | Python, Torch CPU, Transformers, NumPy, librosa, fastdtw. Fast dùng Wav2Vec2 CTC, căn chỉnh âm vị và các bộ chấm học từ đánh giá chuyên gia. Bản đầy đủ cần thêm checkpoint khoảng 1,2 GB. | Chọn Fast trên Windows. English có dữ liệu đối chiếu. Chưa bật Deutsch vì thiếu kiểm chứng trên người học. |
| [Phonoryx](https://github.com/zhihz/Phonoryx/tree/e875968) | [Model card](https://github.com/zhihz/Phonoryx/blob/main/MODEL_CARD.md) mô tả encoder SenseVoiceSmall, CTC 39 âm ARPAbet không phân biệt trọng âm, căn chỉnh và các head theo ngữ cảnh. Có Python web CPU, upstream thử trên Apple M3 16 GB. | Chưa đo RAM hoặc tốc độ trên Windows. Chưa xác nhận cho từ đơn hoặc Deutsch. Không tải engine thứ hai. |
| [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | Runtime hiện tại 0.5.0, ONNX Runtime CPU, get_voices và create. Đã chạy Windows hai luồng với model có sẵn. | Chỉ đọc mẫu. [Danh mục](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) và runtime đều có 20 US, 8 UK. |

- [OpenPronounce licensing](https://github.com/OpenPronounce/OpenPronounce/blob/main/LICENSING.md) áp dụng AGPL-3.0-or-later cho code và scorer đi kèm. Có lựa chọn thương mại riêng. Trước khi phân phối hoặc phục vụ mạng cần xác định phạm vi tác phẩm kết hợp, nghĩa vụ cung cấp mã nguồn tương ứng và các notice, hoặc xin giấy phép phù hợp. Tách service không tự giải quyết các nghĩa vụ này. Không đưa code upstream hay weights vào Git. Xem [NOTICE](https://github.com/OpenPronounce/OpenPronounce/blob/main/NOTICE) cho CMUdict và nguồn dữ liệu.
- [Checkpoint Facebook](https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft) Apache-2.0, revision ae45363bf3413b374fecd9dc8bc1df0e24c3b7f4. Tải config, vocab và pytorch_model.bin 1.263.535.127 byte, đối chiếu SHA-256. Không bật trust_remote_code. Không dùng gTTS dù package khai báo dependency. PyAV đóng gói thư viện FFmpeg, cần kiểm tra license của bản build nếu phân phối.
- Phonoryx MIT cho code mới. [Các head và base](https://github.com/zhihz/Phonoryx/blob/main/MODEL_LICENSE.md) theo [FunASR Model License 1.1](https://huggingface.co/FunAudioLLM/SenseVoiceSmall). Cần bảo lưu thỏa thuận và attribution khi phân phối. Chưa coi đây là phương án MIT trọn bộ.
- Kokoro ONNX MIT, [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) Apache-2.0. V2.3 sử dụng lại gói voice đã cài từ release model-files-v1.0. Chưa thẩm định lại quyền phân phối từng voice, dữ liệu giọng hoặc dependency. Không xếp hạng độ tự nhiên.

## Hợp đồng local V2.3.1

Gateway GET /api/pronunciation/capabilities, POST /api/pronunciation/assess. Mặc định tắt. Cho phép loopback cùng cổng không qua proxy và tùy chọn đúng host ngrok trong PRONUNCIATION_PUBLIC_ORIGIN, yêu cầu Origin khớp khi POST, mã Bearer riêng cho Lab và xác nhận license theo GUIDE-V2.3. GET cùng nguồn có thể thiếu Origin. Mã không được chuyển tiếp đến Python. Không cấu hình proxy xóa dấu vết chuyển tiếp hoặc viết lại host tới localhost. Python 127.0.0.1:8003 có GET /health, GET /capabilities, POST /assess và POST /release nội bộ.

POST gateway nhận body audio nhị phân, X-Demo-Request=1, X-Language=en, X-Mode=read-aloud hoặc free-speech, X-Reference URL-encoded. Một lượt xử lý, không có chỗ chờ, 12 lần/phút ở gateway, tối đa 6 MiB và 20 giây. Decode PyAV xuống float mono 16 kHz từ WAV, Ogg, WebM hoặc MP4 nếu codec hỗ trợ. Hủy hoặc hết hạn inference 75 giây sẽ dừng worker. Worker tự dỡ sau 300–600 giây. Chạy inference offline với hai luồng và một process riêng.

Adapter gọi assess với acoustic, transcription và prosody đều false như CLI Fast. Ba cờ này bỏ so sánh với audio tổng hợp, chép từ và đường cong ngữ điệu. Bộ chấm vẫn lấy đặc trưng cao độ và năng lượng từ audio. Map total, accuracy, fluency, prosodic sang overall, accuracy, fluency, prosody. Không có điểm từ hoặc điểm âm vị. Chỉ dùng cờ mispronounced của engine và thời gian căn chỉnh. Bỏ các từ có cách đọc do engine phỏng đoán. Chuỗi expected và actual là token của engine, chưa đủ căn cứ gắn nhãn IPA hay trọng âm.

Free speech native cần model chép lời khác. V2.3 lấy câu người dùng xác nhận để chấm có tham chiếu. X-Original chỉ được gửi với free-speech và chứa turn.original, tách khỏi reference đã chỉnh. Đây là thông tin do client cung cấp, không phải chứng nhận. Khi thiếu bản gốc, hoặc khi đọc mẫu, worker gọi Whisper local 8001 với language=en, vad=off trên PCM đã cắt, không prompt. Nếu bận, lỗi hoặc quá 12 giây, contentMatch.source là unavailable và Lab vẫn dùng OpenPronounce. Không có bộ nhận diện sai ngôn ngữ riêng. Engine có thể bỏ qua một số lỗi nội dung hoặc khác biệt accent. Khi tín hiệu, căn chỉnh hoặc độ dài không đủ tin cậy, trả reliable=false, reasons và scores rỗng. Với một từ đơn chỉ luyện nghe nói.

## Chính sách 2.3.1

- Áp dụng riêng trong worker. Cửa sổ RMS 25 ms theo audio.quality, ngưỡng tương đối 35 dB theo audio.split_speech và đệm 320 ms. Chỉ lấy biên ngoài, không tăng gain. speechMs là khoảng từ đầu đến cuối hoạt động âm thanh, gồm khoảng nghỉ, không phải thời gian hữu thanh thuần. Đây là ước lượng theo năng lượng, tiếng nền mạnh có thể giữ biên. Timestamp trả về đã cộng offsetMs.
- Dùng tokenizer tương ứng g2p.words_of, số nguyên theo number_words và một số dạng rút gọn không mơ hồ. Căn chỉnh Levenshtein trên từ, chi phí 0 cho đồng âm theo từ điển, bỏ qua cách đọc phỏng đoán khi xác nhận. Không tự giải nghĩa 's hay 'd. Từ điển chỉ có cách đọc đầu tiên, không xử lý chắc chắn từ đa âm theo ngữ cảnh.
- assessmentStatus gồm assessed, needs_review, content_mismatch, insufficient_audio, low_confidence và unsupported. reliable biểu thị có thể hiện điểm câu. scores ánh xạ nguyên giá trị. Không nâng reliable của engine. Lỗi âm thanh, một từ, không đủ dữ liệu, missing do engine phát hiện hoặc nhiều bằng chứng cùng xác nhận sai lệch sẽ ẩn điểm. Whisper riêng lẻ chỉ đưa gợi ý. Content mismatch cần Whisper khác câu cùng alignment thất bại, extra speech vượt ngưỡng upstream, hoặc hỗ trợ tại cùng vị trí từ missing, extra hay chuỗi actual trùng cách đọc từ thay thế. Không có điểm tự tính.
- wordEvidence giữ thông tin kể cả từ bị thiếu. words là phần có thể luyện. mispronunciationProbability và missingProbability là dự đoán lỗi. phones[].heard có thể được upstream gán bằng expected khi dự đoán lỗi thấp. detected dùng actual trên đoạn âm thanh. sentence_probability trong alignment ước lượng khớp câu. extraSpeech là sự kiện âm thanh, còn contentMatch.changes là khác biệt văn bản có thể sai. Xem [benchmark](benchmark-v231.md).

## Đo trên PC Windows (V2.3 cũ)

Ryzen 5 7500F, 32 GB, RTX 5060 Ti 16 GB. BALANCED LM Studio Qwen3 8B. Health thực tế của Whisper là turbo CUDA INT8_FLOAT16. Kokoro CPU. Dùng npm run pronunciation:benchmark. Bản Torch 2.8.0+cpu tải khoảng 619 MB. Ghim NumPy 2.2.6 và Numba 0.61.2 sau khi JIT bản mới chạy rất lâu. Lần probe đầu gồm tạo cache JIT mất 30,03 giây. Sau đó từ service chưa nạp model, lần chấm đầu gồm nạp thư viện, model và inference mất 8,25 giây. Không tách riêng thời gian đọc weights.

| Fixture Kokoro hoặc biến đổi | Giây | Kết quả |
|---|---:|---|
| US ngắn, đã nạp | 0,73 | có điểm |
| UK ngắn | 0,79 | có điểm |
| Câu dài | 2,28 | có điểm |
| Một từ | 0,37 | ẩn điểm |
| Bỏ từ / thêm từ | 0,61 / 0,85 | báo nội dung |
| Khoảng nghỉ 3 giây | 1,39 | có điểm, fluency giảm |
| Nhiễu / im lặng / clipping | 0,06 mỗi mẫu | ẩn điểm |

Tổng RSS cây process đo mỗi 50 ms, có thể tính trùng trang chia sẻ. Idle 38 MiB, sau nạp 2.015 MiB, đỉnh quan sát 2.063 MiB, release thủ công 116 ms còn 39 MiB. CPU warm khoảng 187–196% của một lõi, cold 98%. Không dùng CUDA trong worker. VRAM toàn hệ thống trước, sau nạp và sau release lần lượt 9.479, 9.473, 9.497 MiB. Đây không phải số đo riêng theo process.

| Trạng thái | STT ms | Chat ms | TTS ms | Tổng ms |
|---|---:|---:|---:|---:|
| Chưa nạp | 179 | 1095 | 1015 | 2289 |
| Model trong RAM | 215 | 1090 | 881 | 2186 |
| Khởi chạy cùng assessment dài | 184 | 1019 | 936 | 2139 |

Một lượt mỗi cấu hình với các request cố định, có warmup. Không suy ra cải thiện tốc độ hoặc loại trừ ảnh hưởng khi tải kéo dài.

## Đối chiếu người chấm

[SpeechOcean762](https://www.openslr.org/101/), Zhang và cộng sự, CC BY 4.0, năm chuyên gia. Đọc trong RAM 2 câu đầu của mỗi người trong 12 người đầu theo ID của split test. Sử dụng phần đã tải đủ của archive OpenSLR cùng [nhãn và danh sách test](https://github.com/jimbozhang/speechocean762). Không lưu audio vào repo. Tái lập bằng pronunciation/evaluate.py với archive và hai tệp theo docstring. Nhân nhãn total với 10 để so thang 100. 24/24 được engine chấp nhận, MAE 8,6 điểm, Pearson 0,503. Mẫu 000920002 có nhãn 40, AI 82,3. reliable thể hiện kiểm tra đầu vào và căn chỉnh, không bảo đảm đúng điểm.

[Upstream](https://github.com/OpenPronounce/OpenPronounce/blob/main/docs/limits.md) báo tương quan khi có tham chiếu 0,85 cho người lớn và 0,67 cho trẻ tới 12 tuổi. Corpus chủ yếu người học có tiếng mẹ đẻ là Quan thoại, câu đọc ngắn. Mẫu nhỏ ở đây không ngẫu nhiên và cùng nguồn dữ liệu huấn luyện, khác split. Chưa kiểm chứng riêng người Việt, lời nói tự nhiên hay phân loại theo ngưỡng màu. Không suy rộng chất lượng sang sản phẩm khác.
