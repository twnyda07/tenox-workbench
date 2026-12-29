# 給 Claude 的專案須知

十牛圖修行指南　編輯協作台。

維護細節（帳號、後端、發佈流程、已知的坑）放在維護者本機，不放在這個公開 repo。
在本機工作時，上一層資料夾的須知會自動載入；不在本機就不要動後端。

共通約定：

- 網站檔只有這個 repo 裡這一份；發佈用本機的發佈程式，它會先擋住落後遠端、再蓋版本戳。
- 動手前一定先 `git fetch`，不只一個人在推這個 repo。
- **未經使用者明確授權，不要對後端發出任何寫入請求。**
- **不要要求使用者把密碼貼進對話**，那會留在紀錄裡。需要分析內容時用 `分析報告.html`，
  它在使用者自己的瀏覽器裡解密。

## 資料結構備忘

容易踩到的一點：**人物事例掛在每一冊底下的 `v.people`**，不是頂層欄位。

- `P.vols[]` → `{n, stage, thesis, methods[], chapters[], unplaced[], gaps, people[]}`
- `chapters[]` → `{num, title, sections[]}`
- `sections[]` → `{t, thin, m[]}`，`m[]` 是素材，`thin` 標記素材不足
- `P.ledger` → `{rows[], stats{}}`
- `P.decisions[]` → `{id, kind, title, ctx, opts[], rec, vol}`
