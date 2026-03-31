# 部署文件

- `offerfast.service`：`systemd` 常驻服务
- `offerfast.nginx.conf`：`nginx` 反向代理配置

运行时敏感配置不直接提交到仓库，写入：

- `/root/code/money/.env.runtime`

建议至少包含：

```bash
ADMIN_TOKEN=你的强口令
```
