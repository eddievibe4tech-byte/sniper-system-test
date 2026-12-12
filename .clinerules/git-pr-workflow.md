# Git / PR 流程

- 修改前先開新分支,不直接推 `main`。
- 禁止將 `tmp/`、`*.log` 或未追蹤暫存檔加入 commit;一律明確指定 `git add <files>`。
- 完成後列出變更檔案與驗證結果,建立 PR,但不要自動 merge。
- 針對 code review 的後續異動,必須在對應 PR 下留言,說明調整內容、涉及檔案與驗證結果。
