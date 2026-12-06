# 部署手册（单机版）

> 状态：**脚本已就绪，未在真实主机上执行**（当前无可用 VPS 与域名）。下面每步都给了验证命令，首次上线按序执行并回填结果；nginx 配置本机无 `nginx` 可执行，未做 `nginx -t`。

## 0. 前置条件

- Ubuntu 22.04 / Debian 12（其它发行版需自行换包名），root 或 sudo。
- 域名 + 已签发证书（示例用 Let's Encrypt 路径，需替换 `CHANGE_ME`）。
- 高德 **Web 端（JSAPI）Key** 与 **Web 服务 Key**、安全密钥（服务端持有）。
- 本机端口 8787 未被其他进程占用。

## 1. 系统依赖

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx \
  chromium fonts-noto-cjk fonts-noto-cjk-extra
node -v   # 必须 >= 20.19；推荐 Node 22 LTS（用 nvm 或 NodeSource 安装）
```

`chromium` 与 `fonts-noto-cjk` 是 PDF 导出的硬依赖：缺浏览器返回 `503 pdf_browser_missing`，缺字体则中文变方框。装完用 `fc-list :lang=zh | head` 确认至少有 Noto Sans CJK SC。

## 2. 代码与配置

```bash
sudo useradd -r -s /usr/sbin/nologin amap || true
sudo mkdir -p /opt/amap-sentinel && sudo chown amap:amap /opt/amap-sentinel
# 用 git archive 或 rsync 部署，不要把 .git 与 node_modules 带上
sudo -u amap git clone <repo> /opt/amap-sentinel
cd /opt/amap-sentinel && sudo -u amap npm ci          # 含 playwright-core（serve.mjs 需要）
sudo -u amap npm --prefix app ci && sudo -u amap npm --prefix app run build   # 产出 workbench/
```

`.env`（权限 600，属主 amap）：

```ini
GE_LICENSE_STATUS=unverified     # verified / demo / unverified；未验时商用导出被 403 拦住
AMAP_MCP_WEB_SERVICE_KEY=...     # 服务端专用，不下发浏览器
AMAP_JSAPI_KEY=...               # Web 端（JSAPI）Key
AMAP_SECURITY_JS_CODE=...        # 安全密钥，只给 /_AMapService 代理用（serve.mjs 只读此名）
PORT=8787
```

```bash
sudo -u amap node serve.mjs &     # 先前台跑一次，确认启动日志无报错再交给 systemd
curl -s localhost:8787/api/health | head -c 300
curl -s localhost:8787/api/license
```

## 3. systemd

```bash
sudo cp deploy/systemd/amap-sentinel.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now amap-sentinel
systemctl status amap-sentinel --no-pager
journalctl -u amap-sentinel -n 50 --no-pager
```

> `ProtectSystem=full` 让 `/usr`、`/boot`、`/etc` 只读；若后续需要写 `data/`，把该目录放开或改 `ProtectSystem=strict` + `ReadWritePaths=/opt/amap-sentinel/data`。

## 4. nginx 与证书

```bash
sudo cp deploy/nginx/amap-sentinel.conf /etc/nginx/conf.d/amap-sentinel.conf
sudo sed -i 's/CHANGE_ME/你的域名/g' /etc/nginx/conf.d/amap-sentinel.conf
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d 你的域名
```

`/_AMapService/` 必须整段透传：JSAPI 的 `serviceHost` 指向前缀，改写路径会让安全密钥代理失效（地图直接鉴权失败）。

## 5. 备份与恢复演练

```bash
sudo mkdir -p /var/backups/amap-sentinel
sudo APP_ROOT=/opt/amap-sentinel ./deploy/backup.sh --dry-run
sudo APP_ROOT=/opt/amap-sentinel ./deploy/backup.sh
# crontab -e（amap 用户）：
# 15 3 * * * APP_ROOT=/opt/amap-sentinel /opt/amap-sentinel/deploy/backup.sh >> /var/log/amap-backup.log 2>&1
```

恢复演练（每季度一次，别等到真出事）：

```bash
tar -tzf /var/backups/amap-sentinel/sentinel-<stamp>.tar.gz | head   # 先看清单
sudo systemctl stop amap-sentinel
sudo tar -xzf /var/backups/amap-sentinel/sentinel-<stamp>.tar.gz -C /opt/amap-sentinel
sudo systemctl start amap-sentinel
curl -s localhost:8787/api/health >/dev/null && echo restored
```

`.env` 单独备份（0600），恢复时手动比对，不覆盖线上新密钥。

## 6. 上线验收（逐条打勾）

```bash
curl -s https://你的域名/api/license                      # 状态与预期一致
node work/check-workbench.mjs --base=https://你的域名      # 页面门禁（脚本 22 条，以输出为准）
curl -s -X POST https://你的域名/api/report/pdf \
  -H 'Content-Type: application/json' \
  --data '{"report":{"taskName":"验收样例","sections":[{"title":"结论","paragraphs":["中文不缺字测试"]}],"dataModeSummary":{"realtime":1}}}' \
  -o /tmp/accept.pdf && head -c 5 /tmp/accept.pdf          # 期望 %PDF-
```

检查 `/tmp/accept.pdf` 中文是否为方块：是则回第 1 步装字体并重启服务。

## 7. 已知未验证项

- `nginx -t` 未跑（本机无 nginx）；证书路径与域名未替换。
- systemd 加固参数未在真机验证；若 Chromium 无法启动，先看 `journalctl` 是否 `ProtectHome`/`/tmp` 权限问题。
- 备份恢复只在本地模拟，未在目标主机演练。
- 高德商用许可未落地前，`GE_LICENSE_STATUS` 保持 `unverified`，对外只演示不交付。
