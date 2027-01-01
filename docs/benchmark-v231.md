# Lingua Talk V2.3.1 · Kiểm chứng chấm phát âm

Ngày 01/01/2027. Baseline 6913e9f. OpenPronounce 1.1.0 trên CPU hai luồng. Whisper Small INT8 là service có sẵn trên loopback 8001. Không có audio, transcript cá nhân hay weights trong Git.

## Kết luận

Giữ Fast. Dùng đối chiếu nội dung để hướng dẫn nghe lại khi người dùng yêu cầu chấm. Không coi điểm là xác nhận đã đọc đúng từng từ. Full tốn thêm bộ nhớ và thời gian mà không thay đổi điểm hiển thị trên 23 ca. Cơ chế mới phát hiện thêm sai nội dung nhưng giảm coverage trên dữ liệu người thật. Chưa có bằng chứng cải thiện độ chính xác số điểm.

## 23 cặp audio và reference

A là Fast theo V2.3. B thêm cắt biên. C thêm Whisper local và chính sách đối chiếu. D là Full với cùng input như A, gồm nhận dạng, DTW, audio tham chiếu từ Kokoro local và đường cong ngữ điệu. Checkpoint [facebook/wav2vec2-large-960h](https://huggingface.co/facebook/wav2vec2-large-960h/tree/bdeaacdf88f7a155f50a2704bc967aa81fbbb2ab) Apache-2.0 đã đối chiếu SHA-256 với metadata LFS. Transformers cảnh báo khởi tạo mới masked_spec_embed khi nạp Full. Không huấn luyện thêm. Không gọi gTTS. Full cần encoder và checkpoint CTC bổ sung trong cùng tiến trình. Không chạy hai service đánh giá song song. Không chạy E riêng vì nhánh Full không thay đổi trained scorer hoặc word report theo speech.py và không đổi kết quả A trên bộ này.

Audio đầu là SpeechOcean762 000010011, ngoài tập test bên dưới. Audio thứ hai là developer.wav từ OpenPronounce. Năm cặp cuối dùng Kokoro Bella đọc “Please say the word …” với từ bên trái. Dấu — là ẩn điểm. Cột D giống A ở cả 23 ca.

| Audio | Reference | A và D | B | C | Phản hồi C |
|---|---|---:|---:|---:|---|
| We call it bear | We call it bear | 81,4 | 79,5 | 79,5 | Khớp |
| Như trên | We call it bare | 81,4 | 79,5 | 79,5 | Đồng âm |
| Như trên | We call it pear | 81,5 | 79,6 | 79,6 | Kiểm tra bear / pear |
| Như trên | We call it | 81,8 | 82,2 | 82,2 | Có thể thừa bear |
| Như trên | We call it a bear | 82,4 | 78,9 | 78,9 | Có thể thiếu a |
| Như trên | We call it bear now | — | — | — | Thiếu now |
| Như trên | She wants more milk | — | — | — | Khác câu |
| Hello I am a developer | Đúng câu | 76,6 | 84,7 | 84,7 | Khớp |
| Như trên | Hello I am a designer | 56,1 | 58,8 | — | Khác từ |
| Như trên | Hello I am a doctor | 49,4 | 50,8 | — | Khác từ |
| Như trên | Hello I am developer | 74,8 | 82,7 | 82,7 | Có thể thừa a |
| Như trên | Yellow eye yam uh develops | 72,3 | 79,9 | — | Khác câu |
| Như trên | Please close the kitchen window | — | — | — | Khác câu |
| ship | ship / sheep | 81,7 / 80,7 | 81,7 / 80,7 | 81,7 / — | Có đối chứng |
| think | think / sink | 80,5 / 80,0 | 80,5 / 80,0 | 80,5 / — | Có đối chứng |
| rice | rice / lice | 83,5 / 77,8 | 83,5 / 77,8 | 83,5 / 77,8 | Cần kiểm tra |
| live | live / leave | 82,7 / 74,8 | 82,7 / 74,8 | 82,7 / — | Có đối chứng |
| fifteen | fifteen / fifty | 84,7 / 85,0 | 84,7 / 85,0 | 84,7 / 85,0 | Cần kiểm tra |

Quy ước bảo thủ cho bộ đối chiếu có chủ đích này, chấp nhận nghĩa là vẫn hiện điểm kể cả có cảnh báo. Trong 15 reference sai, A/B/D hiện 12 (80%), C hiện 6 (40%) và cả 6 có cảnh báo. Không từ chối nhầm trong 8 ca hợp lệ gồm một cặp đồng âm. C báo 2/2 trường hợp thiếu từ, 2/2 thừa từ, 8/8 thay một từ, 3/3 khác cả câu hoặc nhiều từ. Đây là ca regression đã biết, số lượng nhỏ và các ca dùng chung audio, không phải ước lượng tỷ lệ trên người dùng. Không điều chỉnh ngưỡng theo các ca này.

| Nhánh | P50 warm ms | P95 warm ms | Median CPU process | RSS cao nhất lấy cuối lượt MiB |
|---|---:|---:|---:|---:|
| A | 672 | 857 | 195% | 1888 |
| B | 613 | 752 | 196% | 1821 |
| C | 1829 | 2181 | 65% | 1843 |
| D | 2961 | 3353 | 137% | 3175 |

Mỗi nhánh loại lượt đầu khỏi warm. D chạy sau A và C sau B, dùng lại model âm vị. Lần đầu D thêm model mất 7193 ms kể cả TTS mẫu. Lần đầu A mất 20584 ms ở lượt đầu máy, B 5644 ms. Không coi các lần đầu này là so sánh cold đồng điều kiện. CPU tính theo một lõi, không bao gồm process Whisper và Kokoro. Thời gian C/D có cả chờ service nên CPU process thấp hơn không đồng nghĩa tổng CPU giảm. Không đo peak liên tục. Không cấp CUDA cho OpenPronounce hoặc Whisper. NVIDIA báo 8354 MiB toàn hệ thống trong một lần lấy mẫu khi BALANCED hoạt động, không quy cho Lab.

## 125 bản ghi người thật

Nguồn [SpeechOcean762, Zhang và cộng sự, 2021, CC BY 4.0](https://www.openslr.org/101/). Archive đầy đủ. Lấy ID đầu theo thứ tự từ điển của từng người trong split test, không lọc theo điểm. Nhãn 30–100 sau khi nhân 10. Tập test khác split train nhưng cùng corpus, tiếng mẹ đẻ Quan thoại. Không suy rộng sang người Việt. Quy ước trẻ em dưới 18 tuổi theo spk2age. Tính MAE và Pearson trên các mẫu có điểm, tính coverage trên toàn bộ mẫu.

| Nhánh | Nhóm | Hiện điểm | MAE | Pearson |
|---|---|---:|---:|---:|
| A | Tất cả | 122/125 (97,6%) | 7,70 | 0,740 |
| C | Tất cả | 112/125 (89,6%) | 7,83 | 0,717 |
| A | Trẻ em | 64/64 | 7,32 | 0,463 |
| C | Trẻ em | 59/64 | 7,22 | 0,511 |
| A | Người lớn | 58/61 | 8,12 | 0,810 |
| C | Người lớn | 53/61 | 8,51 | 0,783 |

Trên 111 mẫu có điểm ở cả hai nhánh, MAE 7,73 → 7,74 và Pearson 0,695 → 0,701. C có 58 assessed, 55 needs_review và 12 content_mismatch. Một ca needs_review không có điểm. Có những ca nhãn 70–80 bị ẩn. Không coi mọi bản ghi có nhãn là đọc hoàn toàn đúng hoặc mọi cảnh báo là lỗi thực. Tập này không có nhãn đúng/sai nội dung độc lập cho từng đối chiếu Whisper.

Lần đầu trong process mới, sau import và trước khi nạp checkpoint, A 5701 ms và C 7150 ms. Warm P50/P95 lần lượt 1032/1984 ms và 2260/4117 ms. RSS lấy cuối lượt cao nhất 2715 và 2722 MiB. Chưa kiểm thử rò bộ nhớ dài hạn.

## Probe qua HTTP và giới hạn

pronunciation/probe.py chạy trên Python service đang phục vụ, mã hóa lại PCM 16 bit trong RAM. Không dùng số từ lượt này thay cho cặp so sánh cùng input phía trên. Với developer.wav, khi không thêm im lặng, điểm là 84,3. Thêm 2, 6 hoặc 12 giây cuối vẫn là 84,3. Thêm 2, 6 hoặc 12 giây đầu đều là 77,6, cả hai đầu 6 giây cũng là 77,6. Mốc phát lại từ cuối lần lượt 900, 2895, 6895, 12895 ms theo phần thêm đầu. Thuật toán giảm ảnh hưởng của độ dài im lặng dư nhưng còn khác biệt khi bản gốc có ít đệm hơn 320 ms. Không tự thêm tín hiệu hoặc đẩy gain. Kiểm tra silence, clipping, quá nhỏ, nhiễu và một từ đều ẩn điểm. Câu có số 2 và I'm nhận điểm.

Probe cũng ghi nhận rice / rice bị từ chối và rice / lice bị ẩn sau khi tạo lại mẫu và mã hóa WAV, trong khi phép so sánh trực tiếp cho điểm cả hai với cảnh báo đối với lice. Trên lượt probe này có một lần từ chối nhầm trong tám ca hợp lệ. Không đủ dữ liệu để quy nguyên nhân riêng cho codec, TTS hay nhận dạng.

Sau khi hoàn thiện đối chiếu ở biên cuối câu, chạy lại qua HTTP cả 20 bản ghi có dấu hiệu thừa từ từ lượt C. Không thay đổi điểm hay coverage. Một trường hợp đổi từ needs_review sang assessed (055470005, vẫn 56,3). Các thống kê trạng thái ở trên thuộc lượt C đầu tiên.

## Tái lập trên Windows

Thực hiện từ worktree V2.3.1, với service Whisper Small và Kokoro sẵn sàng trên 8001/8002. Chuẩn bị archive chính thức ở .runtime/speechocean.tar.gz và checkout upstream ở .runtime/OpenPronounce. Đặt các file cấu hình, processor, tokenizer và pytorch_model.bin đúng revision Full đã xác minh trong .runtime/full960. Các script không tải model. Chỉ chạy benchmark khi worker production đã dỡ, tránh nạp thêm engine. Các lệnh xuất JSONL theo từng fixture công khai, không dùng bản thu cá nhân.

```powershell
$py = '.runtime/pron/Scripts/python.exe'
& $py -B pronunciation/regression.py AD
& $py -B pronunciation/regression.py BC
& $py -B pronunciation/regression.py A corpus
& $py -B pronunciation/regression.py C corpus
& $py -B pronunciation/probe.py
node --env-file=.env scripts/qa-v23.mjs
node --env-file=.env scripts/qa-reliability.mjs --live
```

Dùng Chrome và PLAYWRIGHT_PATH như GUIDE-V2.3. Mỗi lượt benchmark tính thời gian bằng perf_counter, lấy percentile tuyến tính. Score rỗng được tính vào mẫu số coverage và loại khỏi MAE/Pearson. Các test UI dùng mic giả, fixture công khai hoặc tổng hợp, có kiểm tra service offline và lỗi quyền mic. Không lưu audio người dùng.
