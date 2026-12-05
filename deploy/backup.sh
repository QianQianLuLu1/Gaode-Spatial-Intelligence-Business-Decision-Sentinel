#!/usr/bin/env bash
# 选址工作台备份：任务数据、工作台构建产物、验收记录与许可状态文件。
# 密钥单独落 0600，不跟业务包混在一起，避免 tar 包被随手拷走时一起泄露。
#
# 用法：
#   ./deploy/backup.sh              # 正常备份
#   ./deploy/backup.sh --dry-run    # 只打印清单，不写盘
#   APP_ROOT=/opt/amap-sentinel BACKUP_DIR=/var/backups/amap ./deploy/backup.sh
#
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/amap-sentinel}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/amap-sentinel}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
DRY_RUN=0
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=1

if [[ ! -d "$APP_ROOT" ]]; then
  echo "[backup] APP_ROOT 不存在：$APP_ROOT" >&2
  exit 2
fi

# 只备「丢了要重做」的东西：任务导出、构建产物、文档；代码本身在 git 里
ITEMS=()
for item in data workbench docs/验收; do
  [[ -e "$APP_ROOT/$item" ]] && ITEMS+=("$item")
done

if [[ ${#ITEMS[@]} -eq 0 ]]; then
  echo "[backup] 没有可备份的目录，检查 APP_ROOT=$APP_ROOT" >&2
  exit 3
fi

if [[ $DRY_RUN -eq 1 ]]; then
  echo "[backup] dry-run，将打包：${ITEMS[*]}"
  echo "[backup] 目标：$BACKUP_DIR/sentinel-$STAMP.tar.gz 与 sentinel-$STAMP.env"
  exit 0
fi

mkdir -p "$BACKUP_DIR"
tar -czf "$BACKUP_DIR/sentinel-$STAMP.tar.gz" -C "$APP_ROOT" "${ITEMS[@]}"

if [[ -f "$APP_ROOT/.env" ]]; then
  cp "$APP_ROOT/.env" "$BACKUP_DIR/sentinel-$STAMP.env"
  chmod 600 "$BACKUP_DIR/sentinel-$STAMP.env"
fi

# 只清理本脚本产生的旧包，不碰目录里的其他文件
find "$BACKUP_DIR" -maxdepth 1 -name 'sentinel-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
find "$BACKUP_DIR" -maxdepth 1 -name 'sentinel-*.env' -mtime +"$KEEP_DAYS" -delete

echo "[backup] 完成：$BACKUP_DIR/sentinel-$STAMP.tar.gz（保留 ${KEEP_DAYS} 天）"
