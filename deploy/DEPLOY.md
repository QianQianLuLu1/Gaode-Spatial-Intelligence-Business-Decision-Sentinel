# 部署手册（可选单机版）

> 适用范围：**可选**。当前产品的默认交付是静态托管（`GE_STATIC=1` 构建 + 任意静态主机），单机部署只在需要保留同源 `/api/amap/*`、`/api/climate/*`、`/api/report/pdf` 等本地接口时才需要。
> 状态：**脚本已就绪，未在真实主机上执行**（当前无可用 VPS 与域名）。下面每步都给了验证命令，首次上线按序执行并回填结果；仓库**未提供** `deploy/systemd/` 与 `deploy/nginx/` 文件，第 3、4 节给出最小示例，需按主机实际情况自建。

## 0. 前置条件

- Ubuntu 22.04 / Debian 12（其它发行版需自行换包名），root 或 sudo。
- 域名 + 已签发证书（示例用 Let's Encrypt 路径，需替换 `CHANGE_ME`）。
- 高德 Key：当前工作台由使用者页面自填（localStorage），**不需要**服务端注入；只有启用代理通道（`/api/amap/*`、`/_AMapService`）时才需要在 `.env` 里配 Web 服务 Key 与安全密钥。
- 本机端口 8787 未被其他进程占用。

## 1. 系统依赖

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx \
  chromium fonts-noto-cjk fonts-noto-cjk-extra
node -v   # 必须 >= 20.19；推荐 Node 22 LTS（用 nvm 或 NodeSource 安装）
```

`chromium` 与 `fonts-noto-cjk` 只在启用服务端 `/api/report/pdf` 时是硬依赖：缺浏览器返回 `503 pdf_browser_missing`，缺字体则中文变方框。当前工作台用浏览器端 html2pdf.js 导出，不装也能出报告；装完用 `fc-list :lang=zh | head` 确认至少有 Noto Sans CJK SC。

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

> 以下 `.env` **只对旧页（`/legacy`）与 `serve.mjs` 本地兼容通道生效**。当前工作台与 `/demo` 是高德 Key 由使用者在页面「设置 → 高德密钥」自行填入、只存本机浏览器，不读这些变量；纯静态托管时整段可省略，只需保留 `GE_LICENSE_STATUS`。

```ini
GE_LICENSE_STATUS=unverified     # verified / demo / unverified；未验时商用导出被 403 拦住
AMAP_MCP_WEB_SERVICE_KEY=...     # 旧页兼容通道专用，不下发浏览器
AMAP_JSAPI_KEY=...               # 旧页 Web 端（JSAPI）Key
AMAP_SECURITY_JS_CODE=...        # 旧页安全密钥，只给 /_AMapService 代理用（serve.mjs 只读此名）
PORT=8787
```

```bash
sudo -u amap node serve.mjs &     # 先前台跑一次，确认启动日志无报错再交给 systemd
curl -s localhost:8787/api/health | head -c 300
curl -s localhost:8787/api/license
```

## 3. systemd

```bash
sudo cp /dev/stdin /etc/systemd/system/amap-sentinel.service <<'EOF'
[Unit]
Description=AMap Spatial Sentinel (serve.mjs)
After=network.target

[Service]
Type=simple
User=amap
Group=amap
WorkingDirectory=/opt/amap-sentinel
EnvironmentFile=/opt/amap-sentinel/.env
ExecStart=/usr/bin/node /opt/amap-sentinel/serve.mjs
Restart=on-failure
RestartSec=5
ProtectSystem=full
PrivateTmp=true
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now amap-sentinel
systemctl status amap-sentinel --no-pager
journalctl -u amap-sentinel -n 50 --no-pager
```

> `ProtectSystem=full` 让 `/usr`、`/boot`、`/etc` 只读；若后续需要写 `data/`，把该目录放开或改 `ProtectSystem=strict` + `ReadWritePaths=/opt/amap-sentinel/data`。`ExecStart` 的 node 路径以 `command -v node` 实际输出为准。

## 4. nginx 与证书

```bash
sudo tee /etc/nginx/conf.d/amap-sentinel.conf >/dev/null <<'EOF'
server {
    listen 80;
    server_name CHANGE_ME;

    # 全部同源透传给 serve.mjs：它自己托管 workbench/，并转发 /api/*、/_AMapService、/_AMapStyles
    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
EOF
sudo sed -i 's/CHANGE_ME/你的域名/g' /etc/nginx/conf.d/amap-sentinel.conf
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d 你的域名
```

`/_AMapService/` 必须整段透传：JSAPI 的 `serviceHost` 指向前缀，改写路径会让安全密钥代理失效（地图直接鉴权失败）。只做静态托管时不需要本节，直接把 `workbench/` 交给 CDN/静态主机即可。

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
node work/check-workbench.mjs --base=https://你的域名      # 页面门禁（项数以脚本输出为准）
# 可选：仅在启用服务端 PDF 通道时验证；工作台导出不依赖它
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
