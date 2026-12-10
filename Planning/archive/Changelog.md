# Changelog

## 2026-12-10

- **data:** 2026-12-10
- **eng:** Verboo — pro/deepseek-v4.1-flash
- **deploy:** não (commit enviado ao `main`; deploy depende do Dokploy)

### Notificações a clientes — chave de desligamento (e-mail/WhatsApp)

- Adicionada a variável `CLIENT_NOTIFICATIONS_ENABLED`. Com `false`, `notify()` continua registrando a notificação no app (canal `in_app`), mas não envia e-mail nem WhatsApp ao cliente.
- Alertas internos de admin (`ADMIN_ALERT_EMAIL`, `clientId: null`) seguem funcionando.
- Todos os gatilhos automáticos (nova fatura, vencimento, pagamento confirmado, marco de economia, falta de geração, atraso/credenciais da distribuidora) passam por `notify()` e ficam cobertos pelo flag.
- Fora do escopo (continuam enviando): e-mails manuais de cobrança e convite de pagador da Geração Distribuída e reset de senha.
- Documentação em `env.example` e `env.docker.example`; pass-through em `docker-compose.prod.yml`.
- Teste novo cobrindo o flag; suíte de notificações 23/23 e `tsc --noEmit` OK.
- Para ativar: definir `CLIENT_NOTIFICATIONS_ENABLED=false` no ambiente do Dokploy após o deploy deste commit. O valor precisa ser exatamente `false` em minúsculas.

Arquivos: `src/backend/notifications/notify.ts`, `src/backend/notifications/__tests__/notifications.test.ts`, `env.example`, `env.docker.example`, `docker-compose.prod.yml`.