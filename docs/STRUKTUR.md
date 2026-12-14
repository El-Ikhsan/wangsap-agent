# Struktur File — recruiter-recap

Semua file yang dilacak git (tanpa `node_modules/`, `dist/`, `.env`).
Dibuat otomatis dengan `bun run docs:tree` — jangan diedit manual.
Konvensi modul & nama file: lihat `CLAUDE.md` dan `docs/tasks/revisi-02-struktur.md`.

```text
recruiter-recap/
├── .github/
│   └── workflows/
│       └── ci.yml
├── .vscode/
│   └── settings.json
├── apps/
│   ├── admin/
│   │   ├── src/
│   │   │   ├── cli/
│   │   │   │   ├── command-context.ts
│   │   │   │   └── password-prompt.ts
│   │   │   ├── commands/
│   │   │   │   ├── access.commands.ts
│   │   │   │   └── dev.commands.ts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── tsup.config.ts
│   ├── admin-api/
│   │   ├── src/
│   │   │   ├── access/
│   │   │   │   ├── auth.routes.test.ts
│   │   │   │   ├── auth.routes.ts
│   │   │   │   ├── users.routes.test.ts
│   │   │   │   └── users.routes.ts
│   │   │   ├── attendance/
│   │   │   │   ├── invitations.routes.test.ts
│   │   │   │   ├── invitations.routes.ts
│   │   │   │   ├── positions.routes.ts
│   │   │   │   ├── review.routes.ts
│   │   │   │   ├── slots.routes.test.ts
│   │   │   │   └── slots.routes.ts
│   │   │   ├── channels/
│   │   │   │   ├── channels.routes.test.ts
│   │   │   │   └── channels.routes.ts
│   │   │   ├── http/
│   │   │   │   ├── context.types.ts
│   │   │   │   ├── csrf.middleware.ts
│   │   │   │   ├── error.middleware.ts
│   │   │   │   ├── rate-limit.middleware.ts
│   │   │   │   ├── require-permission.middleware.ts
│   │   │   │   ├── router.ts
│   │   │   │   └── session.middleware.ts
│   │   │   ├── messaging/
│   │   │   │   ├── assistant.routes.test.ts
│   │   │   │   ├── assistant.routes.ts
│   │   │   │   ├── conversations.routes.test.ts
│   │   │   │   └── conversations.routes.ts
│   │   │   ├── recap/
│   │   │   │   ├── recap.routes.test.ts
│   │   │   │   └── recap.routes.ts
│   │   │   ├── settings/
│   │   │   │   ├── settings.routes.test.ts
│   │   │   │   └── settings.routes.ts
│   │   │   ├── testing/
│   │   │   │   └── test-app.ts
│   │   │   ├── app.test.ts
│   │   │   ├── app.ts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── tsup.config.ts
│   ├── admin-web/
│   │   ├── src/
│   │   │   ├── access/
│   │   │   │   ├── auth.query.ts
│   │   │   │   ├── change-password-dialog.component.tsx
│   │   │   │   ├── login.page.test.tsx
│   │   │   │   ├── login.page.tsx
│   │   │   │   ├── login.schema.ts
│   │   │   │   ├── profile-dialog.component.tsx
│   │   │   │   ├── user.schema.ts
│   │   │   │   ├── users.page.test.tsx
│   │   │   │   ├── users.page.tsx
│   │   │   │   └── users.query.ts
│   │   │   ├── app/
│   │   │   │   ├── auth-guard.component.tsx
│   │   │   │   ├── forbidden.page.tsx
│   │   │   │   ├── layout.component.test.tsx
│   │   │   │   ├── layout.component.tsx
│   │   │   │   ├── navigation.ts
│   │   │   │   ├── not-found.page.tsx
│   │   │   │   ├── providers.tsx
│   │   │   │   └── router.tsx
│   │   │   ├── attendance/
│   │   │   │   ├── attendance.page.test.tsx
│   │   │   │   ├── attendance.page.tsx
│   │   │   │   ├── create-slot-dialog.component.tsx
│   │   │   │   ├── invite-dialog.component.tsx
│   │   │   │   ├── invite-form.component.tsx
│   │   │   │   ├── position-detail.page.test.tsx
│   │   │   │   ├── position-detail.page.tsx
│   │   │   │   ├── position-dialog.component.tsx
│   │   │   │   ├── position.schema.ts
│   │   │   │   ├── positions.page.test.tsx
│   │   │   │   ├── positions.page.tsx
│   │   │   │   ├── positions.query.ts
│   │   │   │   ├── reason-dialog.component.tsx
│   │   │   │   ├── recipients-input.component.tsx
│   │   │   │   ├── review-card.component.tsx
│   │   │   │   ├── review.page.test.tsx
│   │   │   │   ├── review.page.tsx
│   │   │   │   ├── review.query.ts
│   │   │   │   ├── review.schema.ts
│   │   │   │   ├── slot-detail.page.test.tsx
│   │   │   │   ├── slot-detail.page.tsx
│   │   │   │   ├── slot.schema.test.ts
│   │   │   │   ├── slot.schema.ts
│   │   │   │   ├── slots-table.component.tsx
│   │   │   │   └── slots.query.ts
│   │   │   ├── channels/
│   │   │   │   ├── bot.schema.ts
│   │   │   │   ├── channels.page.test.tsx
│   │   │   │   ├── channels.page.tsx
│   │   │   │   ├── channels.query.ts
│   │   │   │   ├── create-bot-dialog.component.tsx
│   │   │   │   ├── link-dialog.component.tsx
│   │   │   │   ├── link-panel.component.tsx
│   │   │   │   ├── move-number-dialog.component.tsx
│   │   │   │   └── move-number.schema.ts
│   │   │   ├── components/
│   │   │   │   ├── ui/
│   │   │   │   │   ├── alert-dialog.tsx
│   │   │   │   │   ├── badge.tsx
│   │   │   │   │   ├── button.tsx
│   │   │   │   │   ├── calendar.tsx
│   │   │   │   │   ├── card.tsx
│   │   │   │   │   ├── dialog.tsx
│   │   │   │   │   ├── dropdown-menu.tsx
│   │   │   │   │   ├── input.tsx
│   │   │   │   │   ├── label.tsx
│   │   │   │   │   ├── popover.tsx
│   │   │   │   │   ├── select.tsx
│   │   │   │   │   ├── separator.tsx
│   │   │   │   │   ├── sheet.tsx
│   │   │   │   │   ├── skeleton.tsx
│   │   │   │   │   ├── sonner.tsx
│   │   │   │   │   ├── switch.tsx
│   │   │   │   │   ├── table.tsx
│   │   │   │   │   └── textarea.tsx
│   │   │   │   ├── breadcrumbs.component.tsx
│   │   │   │   ├── confirm-dialog.component.tsx
│   │   │   │   ├── data-table.component.tsx
│   │   │   │   ├── date-picker.component.tsx
│   │   │   │   ├── date-range-picker.component.tsx
│   │   │   │   ├── empty-state.component.tsx
│   │   │   │   ├── error-state.component.tsx
│   │   │   │   ├── filter-select.component.tsx
│   │   │   │   ├── form-field.component.tsx
│   │   │   │   ├── loading-state.component.tsx
│   │   │   │   ├── page-header.component.tsx
│   │   │   │   ├── page-tabs.component.tsx
│   │   │   │   ├── status-badge.component.tsx
│   │   │   │   ├── time-picker.component.test.tsx
│   │   │   │   └── time-picker.component.tsx
│   │   │   ├── lib/
│   │   │   │   ├── api.ts
│   │   │   │   ├── format.ts
│   │   │   │   ├── notify.ts
│   │   │   │   ├── period.ts
│   │   │   │   ├── query-client.ts
│   │   │   │   └── utils.ts
│   │   │   ├── messaging/
│   │   │   │   ├── agent-profile-card.component.tsx
│   │   │   │   ├── assistant.page.test.tsx
│   │   │   │   ├── assistant.page.tsx
│   │   │   │   ├── assistant.query.ts
│   │   │   │   ├── assistant.schema.ts
│   │   │   │   ├── conversation-list.component.tsx
│   │   │   │   ├── conversation-thread.component.tsx
│   │   │   │   ├── conversations.page.test.tsx
│   │   │   │   ├── conversations.page.tsx
│   │   │   │   ├── conversations.query.ts
│   │   │   │   └── faq-card.component.tsx
│   │   │   ├── recap/
│   │   │   │   ├── overview.page.test.tsx
│   │   │   │   ├── overview.page.tsx
│   │   │   │   ├── recap-tables.component.tsx
│   │   │   │   └── recap.query.ts
│   │   │   ├── settings/
│   │   │   │   ├── setting-item.component.tsx
│   │   │   │   ├── settings.page.test.tsx
│   │   │   │   ├── settings.page.tsx
│   │   │   │   ├── settings.query.ts
│   │   │   │   └── settings.schema.ts
│   │   │   ├── testing/
│   │   │   │   ├── render.tsx
│   │   │   │   └── setup.ts
│   │   │   ├── index.css
│   │   │   └── main.tsx
│   │   ├── components.json
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── vite.config.ts
│   ├── mcp-server/
│   │   ├── src/
│   │   │   ├── access/
│   │   │   │   └── token.middleware.ts
│   │   │   ├── attendance/
│   │   │   │   └── review.tools.ts
│   │   │   ├── channels/
│   │   │   │   └── health.tools.ts
│   │   │   ├── recap/
│   │   │   │   └── recap.tools.ts
│   │   │   ├── shared/
│   │   │   │   └── tool-context.ts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── tsup.config.ts
│   ├── wa-gateway/
│   │   ├── src/
│   │   │   ├── channels/
│   │   │   │   ├── baileys.adapter.ts
│   │   │   │   ├── gateway-lock.handler.test.ts
│   │   │   │   ├── gateway-lock.handler.ts
│   │   │   │   ├── link-preview.adapter.test.ts
│   │   │   │   ├── link-preview.adapter.ts
│   │   │   │   └── wa-auth-state.adapter.ts
│   │   │   ├── http/
│   │   │   │   └── health.ts
│   │   │   ├── messaging/
│   │   │   │   ├── inbound.handler.ts
│   │   │   │   └── outbox-sender.handler.ts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── tsup.config.ts
│   └── worker/
│       ├── src/
│       │   ├── attendance/
│       │   │   └── h1-reminder.handler.ts
│       │   ├── bin/
│       │   │   └── migrate.ts
│       │   ├── classification/
│       │   │   ├── classifier.factory.ts
│       │   │   └── classify-message.handler.ts
│       │   ├── messaging/
│       │   │   ├── agent-reply-request.handler.ts
│       │   │   └── agent-reply.handler.ts
│       │   └── index.ts
│       ├── package.json
│       ├── tsconfig.json
│       └── tsup.config.ts
├── docs/
│   ├── adr/
│   │   ├── 0015-modul-lintas-lapisan.md
│   │   ├── 0016-admin-ui-react-vite.md
│   │   ├── 0017-operasi-lewat-admin-ui.md
│   │   ├── 0018-asisten-whatsapp.md
│   │   ├── 0019-percakapan-kotak-masuk.md
│   │   └── README.md
│   ├── runbooks/
│   │   ├── menjalankan-lokal.md
│   │   └── operasional.md
│   ├── tasks/
│   │   ├── revisi-01.md
│   │   ├── revisi-02-struktur.md
│   │   └── revisi-03-ui.md
│   └── STRUKTUR.md
├── infra/
│   ├── backup/
│   │   └── backup.sh
│   ├── caddy/
│   │   └── Caddyfile
│   ├── docker/
│   │   ├── caddy.Dockerfile
│   │   ├── Dockerfile
│   │   └── local.Dockerfile
│   ├── compose.local.yml
│   └── compose.prod.yml
├── ml/
│   └── intent-classifier/
│       ├── data/
│       │   └── README.md
│       ├── README.md
│       ├── requirements.txt
│       └── train.py
├── packages/
│   ├── ai/
│   │   ├── src/
│   │   │   ├── gemini-agent.responder.test.ts
│   │   │   ├── gemini-agent.responder.ts
│   │   │   ├── gemini.classifier.ts
│   │   │   ├── index.ts
│   │   │   └── onnx.classifier.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── config/
│   │   ├── src/
│   │   │   ├── env.ts
│   │   │   ├── index.ts
│   │   │   └── logger.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── core/
│   │   ├── src/
│   │   │   ├── access/
│   │   │   │   ├── access.port.ts
│   │   │   │   ├── access.types.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── permissions.rules.test.ts
│   │   │   │   └── permissions.rules.ts
│   │   │   ├── attendance/
│   │   │   │   ├── attendance.port.ts
│   │   │   │   ├── attendance.types.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── intent.rules.ts
│   │   │   │   ├── position.rules.test.ts
│   │   │   │   ├── position.rules.ts
│   │   │   │   ├── rsvp.rules.test.ts
│   │   │   │   └── rsvp.rules.ts
│   │   │   ├── channels/
│   │   │   │   ├── channel.port.ts
│   │   │   │   ├── channels.port.ts
│   │   │   │   ├── channels.types.ts
│   │   │   │   └── index.ts
│   │   │   ├── classification/
│   │   │   │   ├── chain.classifier.test.ts
│   │   │   │   ├── chain.classifier.ts
│   │   │   │   ├── classification.types.ts
│   │   │   │   ├── classifier.port.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── rule.classifier.test.ts
│   │   │   │   └── rule.classifier.ts
│   │   │   ├── messaging/
│   │   │   │   ├── agent-profile.constants.ts
│   │   │   │   ├── agent-profile.rules.test.ts
│   │   │   │   ├── agent-profile.rules.ts
│   │   │   │   ├── agent-reply.rules.test.ts
│   │   │   │   ├── agent-reply.rules.ts
│   │   │   │   ├── candidate-message.templates.test.ts
│   │   │   │   ├── candidate-message.templates.ts
│   │   │   │   ├── faq-topic.rules.test.ts
│   │   │   │   ├── faq-topic.rules.ts
│   │   │   │   ├── inbox.rules.test.ts
│   │   │   │   ├── inbox.rules.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── messaging.port.ts
│   │   │   │   └── messaging.types.ts
│   │   │   ├── recap/
│   │   │   │   ├── index.ts
│   │   │   │   ├── recap.port.ts
│   │   │   │   └── recap.types.ts
│   │   │   ├── settings/
│   │   │   │   ├── index.ts
│   │   │   │   ├── settings.constants.ts
│   │   │   │   ├── settings.port.ts
│   │   │   │   └── settings.types.ts
│   │   │   ├── shared/
│   │   │   │   ├── clock.ts
│   │   │   │   ├── datetime.ts
│   │   │   │   ├── ids.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── phone.test.ts
│   │   │   │   ├── phone.ts
│   │   │   │   └── text.ts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── db/
│   │   ├── migrations/
│   │   │   ├── meta/
│   │   │   │   ├── _journal.json
│   │   │   │   ├── 0000_snapshot.json
│   │   │   │   ├── 0001_snapshot.json
│   │   │   │   ├── 0002_snapshot.json
│   │   │   │   ├── 0003_snapshot.json
│   │   │   │   ├── 0004_snapshot.json
│   │   │   │   ├── 0005_snapshot.json
│   │   │   │   ├── 0006_snapshot.json
│   │   │   │   ├── 0007_snapshot.json
│   │   │   │   ├── 0008_snapshot.json
│   │   │   │   ├── 0009_snapshot.json
│   │   │   │   ├── 0010_snapshot.json
│   │   │   │   ├── 0011_snapshot.json
│   │   │   │   ├── 0012_snapshot.json
│   │   │   │   ├── 0013_snapshot.json
│   │   │   │   └── 0014_snapshot.json
│   │   │   ├── 0000_init.sql
│   │   │   ├── 0001_add_supervisor_role.sql
│   │   │   ├── 0002_add_auth.sql
│   │   │   ├── 0003_wa_accounts_qr.sql
│   │   │   ├── 0004_agent_foundation.sql
│   │   │   ├── 0005_agent_escalation.sql
│   │   │   ├── 0006_outbox_read.sql
│   │   │   ├── 0007_contact_push_name.sql
│   │   │   ├── 0008_position_details.sql
│   │   │   ├── 0009_review_labels.sql
│   │   │   ├── 0010_contact_wa_identity.sql
│   │   │   ├── 0011_agent_pause.sql
│   │   │   ├── 0012_agent_reply_request.sql
│   │   │   ├── 0013_slot-maps-url.sql
│   │   │   ├── 0014_slot-invitation-text.sql
│   │   │   └── README.md
│   │   ├── src/
│   │   │   ├── bin/
│   │   │   │   └── migrate.ts
│   │   │   ├── repositories/
│   │   │   │   ├── access/
│   │   │   │   │   ├── audit.repository.ts
│   │   │   │   │   ├── recruiter.repository.ts
│   │   │   │   │   └── session.repository.ts
│   │   │   │   ├── attendance/
│   │   │   │   │   ├── invitation.repository.ts
│   │   │   │   │   ├── reminder.repository.ts
│   │   │   │   │   ├── review.repository.ts
│   │   │   │   │   └── slot.repository.ts
│   │   │   │   ├── channels/
│   │   │   │   │   ├── channel-health.repository.ts
│   │   │   │   │   ├── channel.repository.ts
│   │   │   │   │   ├── gateway-lock.repository.ts
│   │   │   │   │   └── wa-auth.repository.ts
│   │   │   │   ├── messaging/
│   │   │   │   │   ├── _agent-paused.ts
│   │   │   │   │   ├── _escalation-answered.ts
│   │   │   │   │   ├── conversation.repository.ts
│   │   │   │   │   ├── faq.repository.ts
│   │   │   │   │   ├── inbox.repository.ts
│   │   │   │   │   ├── message.repository.ts
│   │   │   │   │   └── outbox.repository.ts
│   │   │   │   ├── recap/
│   │   │   │   │   └── recap.repository.ts
│   │   │   │   └── settings/
│   │   │   │       └── settings.repository.ts
│   │   │   ├── schema/
│   │   │   │   ├── _helpers.ts
│   │   │   │   ├── access.schema.ts
│   │   │   │   ├── attendance.schema.ts
│   │   │   │   ├── channels.schema.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── messaging.schema.ts
│   │   │   │   ├── recap.schema.ts
│   │   │   │   └── settings.schema.ts
│   │   │   ├── client.ts
│   │   │   ├── index.ts
│   │   │   ├── run-migrations.ts
│   │   │   └── seed.ts
│   │   ├── test/
│   │   │   └── schema-contract.sql
│   │   ├── drizzle.config.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── services/
│       ├── src/
│       │   ├── access/
│       │   │   ├── auth.service.test.ts
│       │   │   ├── auth.service.ts
│       │   │   ├── users.service.test.ts
│       │   │   └── users.service.ts
│       │   ├── attendance/
│       │   │   ├── inbound.service.test.ts
│       │   │   ├── inbound.service.ts
│       │   │   ├── invitation-template.service.test.ts
│       │   │   ├── invitation.service.test.ts
│       │   │   ├── invitation.service.ts
│       │   │   ├── review.service.test.ts
│       │   │   └── review.service.ts
│       │   ├── channels/
│       │   │   ├── channel.service.test.ts
│       │   │   └── channel.service.ts
│       │   ├── messaging/
│       │   │   ├── agent-reply.service.test.ts
│       │   │   ├── agent-reply.service.ts
│       │   │   ├── assistant.service.test.ts
│       │   │   ├── assistant.service.ts
│       │   │   ├── inbox.service.test.ts
│       │   │   └── inbox.service.ts
│       │   ├── recap/
│       │   │   ├── recap.service.test.ts
│       │   │   └── recap.service.ts
│       │   ├── settings/
│       │   │   ├── settings.service.test.ts
│       │   │   └── settings.service.ts
│       │   ├── shared/
│       │   │   ├── context.ts
│       │   │   ├── errors.ts
│       │   │   ├── index.ts
│       │   │   └── logger.ts
│       │   ├── testing/
│       │   │   └── fakes.ts
│       │   └── index.ts
│       ├── package.json
│       └── tsconfig.json
├── scripts/
│   ├── bootstrap-deps.sh
│   ├── check-filenames.ts
│   ├── db-test.sh
│   └── docs-tree.ts
├── .dependency-cruiser.cjs
├── .dependency-cruiser.tsconfig.json
├── .dockerignore
├── .env.example
├── .env.production.example
├── .gitignore
├── .nvmrc
├── biome.json
├── bun.lock
├── bunfig.toml
├── CLAUDE.md
├── package.json
├── README.md
└── tsconfig.base.json
```
