# GlobalStore Seedream

在 API 配置中选择 GlobalStore Seedream，填写 API Key，并按需修改 Base URL、画幅比例和分辨率。合成台使用同一套配置。默认模型 ID 是 `seedream_5.0Pro`；选择「自定义模型 ID」后可以填写其他模型。

- 默认 Base URL：`https://saas.globalstore.ai/kyyReactApiServer`
- 提交：`POST {base}/v2/model-center/tasks`
- 查询：`GET {base}/v2/model-center/tasks/{id}`，约每 6 秒一次，直到 `completed` 或 `failed`
- 请求体：`model`、`prompt`、`reference_images`、`aspect_ratio`、`resolution`
- 鉴权：`Authorization: Bearer <API_KEY>`
- 画幅：`1:1`、`3:4`、`4:3`、`16:9`、`9:16`、`3:2`、`2:3`、`21:9`（默认 `1:1`）
- 分辨率：`1K`、`2K`（默认 `1K`）
- 参考图最多 10 张，且必须是可公开访问的 HTTPS URL。图库相对路径会通过现有的 `toPublicHttpsUrl` 转成公网地址。本地上传、`data:` / `blob:` 以及非 HTTPS 地址会在提交前失败，不会发出请求。
- 成功后读取任务里的 `result_url` 或 `image_url`。开启本站代理时，由同源 `/api/globalstore/result` 重新查询该任务并下载图片，浏览器不直接请求结果 CDN，因此结果站缺少 CORS 也不会失败。结果地址会过期；下载请求不把 API Key 发给图片主机。关闭代理时才由浏览器直接下载。
- 提交不是幂等的。请求发出前会先保存「结果未知」记录；只有明确的 400/401/403/404/413/422 才会清除记录。网络错误、429 和 5xx 都保留记录，且不会自动重试提交。刷新后只查询已保存的任务编号。
- 切换到该渠道时默认打开本站 `/api/proxy`。代理白名单包含精确 origin `https://saas.globalstore.ai`。

参考：[seedream_5.0Pro](https://docs.globalstore.ai/api-reference/model-center/image-gen/seedream_5.0pro)。
