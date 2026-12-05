# CodeSlay Architecture & Module Map

> **Low-Token Rule:** Read this map first before broad searches. Use targeted grep (`rg -n`) + ranged `read_file` (`< 150` lines) on the exact paths and line ranges listed below. Keep `.codeslay-index.xml` refreshed via `npm run index:code`.

---

## 1. Visual Select-to-Edit AST Tagging, Overlay & Hybrid Patcher

### Server / Vite / AST Modules (`app/lib/codeslay/`)
- `app/lib/codeslay/oid-transformer.ts` (`222`L) — Exports `OidTransformResult` (`L4`), `OidTransformOptions` (`L9`), `toRelativeSourcePath` (`L54`), `shouldTransformOidFile` (`L68`, scoped to `/src/*.{jsx,tsx}`), `injectOidAttributes` (`L156`, injects `data-cs-oid="<file>:<line>:<col>"`).
- `app/lib/codeslay/vite-plugin-oid.ts` (`57`L) — Exports `CodeslayOidPluginOptions` (`L3`), `codeslayOidPlugin` (`L10`, `apply: 'serve'` dev-only + LRU cache). Built into [public/codeslay-vite-plugin.mjs](file:///home/manafkemo/projects/bolt.diy/public/codeslay-vite-plugin.mjs) via [scripts/build-codeslay-plugin.mjs](file:///home/manafkemo/projects/bolt.diy/scripts/build-codeslay-plugin.mjs).
- `app/lib/codeslay/webcontainer-runtime.ts` (`219`L) — Exports `CODESLAY_VITE_SHIM_MARKER` (`L7`), `createViteWrapperConfigSource` (`L25`), `createViteBinShimSource` (`L49`), `isDevServerCommand` (`L146`), `extractCommandDirectory` (`L158`), `ensureCodeslayViteRuntime` (`L163`, writes dev wrapper under `node_modules/.codeslay/`).
- `app/lib/codeslay/tailwind-controls.ts` (`188`L) — Exports `TailwindControlCategory` (`L1`), `TailwindOption` (`L3`), `TAILWIND_*` option lists (`L9-L80`), `extractTailwindClass` (`L113`), `applyTailwindClass` (`L125`), `getPreviewCssForTailwind` (`L142`).
- `app/lib/codeslay/visual-edits.ts` (`83`L) — Exports `MAX_PENDING_VISUAL_EDITS` (`L3`, `5`), `VISUAL_EDITS_PROMPT_PREFIX` (`L5`), `VisualEditKind` (`L8`), `PendingVisualEdit` (`L10`), `upsertPendingVisualEdit` (`L24`), `formatVisualEditsPrompt` (`L62`).
- `app/lib/codeslay/ast-patcher.ts` (`506`L) — Exports `ParsedOid` (`L6`), `FallbackVisualEdit` (`L12`), `AstPatchFileResult` (`L17`), `parseOid` (`L72`), `patchFileAst` (`L310`, zero-token deterministic AST text/`src`/Tailwind patching).
- `app/lib/codeslay/micro-diff-prompt.ts` (`208`L) — Exports `VisualEditFileIO` (`L4`), `HybridVisualEditResult` (`L9`), `buildMicroDiffPrompt` (`L88`), `applyVisualEditsHybrid` (`L139`, deterministic AST first, compact snippet prompt fallback).

### Visual Editor UI & Preview Overlay
- `public/inspector-script.js` (`769`L) — Iframe hover/select overlay (`rAF`-throttled hover, attaches listeners only while Visual Edit mode is active, `postMessage` payload with `data-cs-oid`, `innerText`, `className`, `src`, styles).
- `app/components/workbench/Inspector.tsx` (`136`L) — Exports `ElementInfo` (`L9`), `Inspector` (`L35`).
- `app/components/workbench/InspectorPanel.tsx` (`409`L) — Exports `InspectorPanel` (`L71`, text editor, Tailwind quick controls, image uploader/URL swapper).
- `app/components/workbench/Preview.tsx` (`1578`L) — Visual Edit toggle (`L1201-L1218`), `pendingVisualEdits` state & bar (`L84`, `L1516-L1565`), `applyVisualEditsHybrid` dispatch (`L928-L1090`), `InspectorPanel` mount (`L1566-L1574`).

---

## 2. Dual Server-Side Whisper Voice Transcription
- `app/lib/.server/audio/transcribe.server.ts` (`298`L) — Exports `WHISPER_DOMAIN_PROMPT` (`L5`), `GROQ_TRANSCRIBE_URL` (`L8`), `GROQ_WHISPER_MODEL` (`L9`), `DEFAULT_LOCAL_WHISPER_URL` (`L10`), `LOCAL_ONNX_WHISPER_MODEL` (`L11`), `DEFAULT_WHISPER_CACHE_DIR` (`L12`), `TranscribeOptions` (`L14`), `TranscribeResult` (`L25`), `formatTranscript` (`L35`), `transcribeWithGroq` (`L43`, Tier 1), `transcribeWithLocalMicroservice` (`L85`, Tier 2A Python `faster-whisper`), `transcribeWithOnnxNode` (`L209`, Tier 2B `@huggingface/transformers`), `transcribeAudio` (`L238`).
- `app/routes/api.transcribe.ts` (`89`L) — Exports `action` (`L16`, `POST /api/transcribe` multipart handler).
- `app/lib/hooks/useWhisperRecorder.ts` (`328`L) — Exports `UseWhisperRecorderOptions` (`L4`), `UseWhisperRecorderReturn` (`L12`), `formatRecordingTime` (`L36`), `useWhisperRecorder` (`L43`, `MediaRecorder` + waveform levels + `/api/transcribe` upload).
- `app/components/chat/SpeechRecognition.tsx` (`114`L) — Exports `SpeechRecognitionButton`, `VoiceRecorderBar`.
- Setup scripts: `scripts/setup-whisper.sh`, `scripts/whisper-server.py`.

---

## 3. Auth, Cloud Projects, Credits & Rollback Refund (`< 200` lines/file)

### Backend Services & Handlers (`app/lib/codeslay/auth-billing/`)
- `schema.ts` (`79`L) — Exports `UserPlan` (`L3`, `'none' | 'pro' | 'agency'`), `CreditReason` (`L4`), `users` (`L6`, `plan` default `'none'`, `creditsBalance` default `0`), `projects` (`L16`), `projectSnapshots` (`L27`), `creditLedger` (`L42`), `UserRow`/`PublicUser`/`CloudProjectSummary`/`CloudProjectDetail` (`L55-L79`).
- `db.ts` (`182`L) — Exports `CodeslayDb` (`L5`), `DatabaseHandle` (`L7`), `ensureSchema` (`L68`), `getDatabase` (`L75`, auto-migrates `./data/codeslay.db` across auth, deploy, and agency tables), `closeAllDatabases`.
- `compression.ts` (`104`L) — Exports `compressFilesSnapshot` (`L62`), `decompressFilesSnapshot` (`L81`).
- `session.ts` (`71`L) — Exports `SESSION_COOKIE_NAME` (`L3`), `getSessionUserId` (`L38`), `commitUserSessionCookie` (`L50`), `destroyUserSessionCookie` (`L63`).
- `auth.service.ts` (`124`L) — Exports `AuthServiceError` (`L8`), `toPublicUser` (`L18`), `registerUser` (`L44`, `plan='none'`, `creditsBalance=0`), `loginUser` (`L87`), `getPublicUserById` (`L115`).
- `projects.service.ts` (`128`L) — Exports `ProjectServiceError` (`L6`), `listUserProjects` (`L17`), `getUserProjectById` (`L35`), `saveUserProject` (`L63`), `deleteUserProject` (`L107`).
- `creditsPolicy.ts` (`75`L) — Exports `CREDIT_COSTS` (`L6`: `-5` AI chat, `0` AST patch, `-2` visual LLM batch), `resolvePromptCreditCost` (`L21`), `hasPaidCreditAccess` (`L39`), `buildAuthRequiredResponse` (`L44`), `buildPaymentRequiredResponse` (`L55`).
- `billingService.ts` (`165`L) — Exports `InsufficientCreditsError` (`L8`), `BillingServiceError` (`L27`), `SnapshotSummary` (`L37`), `ensureSufficientCredits` (`L47`), `chargeCreditsAndCreateSnapshot` (`L67`), re-exports rollback service (`L165`).
- `rollbackService.ts` (`133`L) — Exports `listProjectSnapshots` (`L8`), `rollbackProjectToSnapshot` (`L31`, atomic file restore + `refunded` marking + `'rollback_refund'` credit return).
- `http-handlers.ts` (`128`L), `project-handlers.ts` (`95`L), `snapshot-handlers.ts` (`162`L) — Request/Response handlers + `enforceChatCreditsIfAuthenticated` (`L40`).
- `vite-bridge.ts` (`159`L) — Exports `codeslayAuthBridgePlugin` (`Vite` Node middleware for `/sites/*`, `*.codeslay.site`/custom hosts, `/api/deploy*`, `/api/agency/*`, `/api/portal/*`, `/api/auth/*`, `/api/projects*`, `/api/credits/charge`, and `/api/chat` `401`/`402` gate).

### Client Stores & Auth UI (`app/lib/codeslay/auth-billing/` & `app/components/codeslay/auth/`)
- `auth-store.ts` (`157`L) — Exports `authUserAtom`, `authLoadingAtom`, `authModalOpenAtom`, `authModalModeAtom`, `cloudProjectsAtom`, `openAuthModal`, `closeAuthModal`, `refreshCloudProjects`, `fetchCurrentUser`, `registerAccount`, `loginAccount`, `logoutAccount`, `saveCloudProject`, `loadCloudProjectById`.
- `credits-client.ts` (`183`L) — Exports `insufficientCreditsAtom`, `projectSnapshotsAtom`, `versionHistoryOpenAtom`, `fetchProjectSnapshots`, `chargeTurnCreditsAndSnapshot`, `rollbackProjectVersion`.
- `cloud-sync.ts` (`154`L) — Exports `getMappedCloudProjectId`, `setMappedCloudProjectId`, `syncCurrentProjectToCloud`, `restoreCloudProjectToWorkbench`, `useCloudProjectSync`.
- `AuthModal.tsx` (`151`L) — Exports `AuthModal` (`L14`).
- `HeaderAuthPill.tsx` (`191`L) — Exports `HeaderAuthPill` (`L19`, `"Sign In / Get Started"` or user avatar + `creditsBalance` + cloud projects dropdown).
- `OutOfCreditsBanner.tsx` (`59`L) — Exports `OutOfCreditsBanner` (`L10`, `402` Pro/Agency upgrade & rollback prompt).
- `VersionHistoryDrawer.tsx` (`168`L) — Exports `VersionHistoryDrawer` (`L25`, snapshot list + `"Rollback (+N)"` refund flow).

### Remix API Routes (`app/routes/` & `app/routes.ts`)
- `api.auth.register.ts` (`/api/auth/register`), `api.auth.login.ts` (`/api/auth/login`), `api.auth.logout.ts` (`/api/auth/logout`), `api.auth.me.ts` (`/api/auth/me`)
- `api.projects.ts` (`/api/projects`), `api.projects.$id.ts` (`/api/projects/:id`)
- `api.credits.charge.ts` (`/api/credits/charge`), `api.projects.$id.snapshots.ts` (`/api/projects/:id/snapshots`), `api.projects.$id.rollback.ts` (`/api/projects/:id/rollback`)
- `api.transcribe.ts` (`/api/transcribe`), `api.chat.ts` (`/api/chat` with `enforceChatCreditsIfAuthenticated` & server-managed AI provider enforcement), `api.models.ts` (`/api/models`), `api.llmcall.ts` (`/api/llmcall`), `api.enhancer.ts` (`/api/enhancer`), `api.check-env-key.ts` (`/api/check-env-key`)
- `api.deploy.ts` (`/api/deploy`), `api.deploy.verify-tls.ts` (`/api/deploy/verify-tls`), `api.deploy.$projectId.ts` (`/api/deploy/:projectId`), `api.deploy.$projectId.domain.ts` (`/api/deploy/:projectId/domain`)
- `api.agency.profile.ts` (`/api/agency/profile`), `api.agency.invites.ts` (`/api/agency/invites`), `api.agency.invites.$id.ts` (`/api/agency/invites/:id`), `api.portal.$token.ts` (`/api/portal/:token`), `api.portal.$token.feedback.ts` (`/api/portal/:token/feedback`), `portal.$token.tsx` (`/portal/:token`)

---

## 4. Instant Publishing (`*.codeslay.site`), Custom Domains & On-Demand TLS (`< 200` lines/file)

### Backend Deploy & Hosting Modules (`app/lib/codeslay/deploy/`)
- `deploy-schema.ts` (`36`L) — Exports `deployments` Drizzle table, `DeploymentRow`, `NewDeploymentRow`, `DeploymentPublicDto`.
- `bundle-writer.ts` (`161`L) — Exports `resolvePublishedSitesRoot`, `normalizeDeploymentSlug`, `extractStaticBundle`, `writePublishedBundleToDisk` (`./data/published-sites/<slug>/`).
- `domain-dns.ts` (`117`L) — Exports `getCnameTarget`, `getSiteBaseDomain`, `stripHostPort`, `normalizeCustomDomain`, `extractWildcardSlug`, `verifyDomainDns` (`node:dns/promises` CNAME/A verification).
- `host-resolver.ts` (`104`L) — Exports `isTlsDomainAllowed` (Caddy `ask` check), `resolveDeploymentSlugByHost`, `resolveAgencyPortalByHost`.
- `deploy.service.ts` (`183`L) — Exports `DeployServiceError`, `formatDeploymentDto`, `publishProjectBundle` (paid/credit gated + versioned), `getDeploymentByProjectId`, `connectAndVerifyCustomDomain`.
- `site-host-middleware.ts` (`172`L) — Exports `getMimeType`, `servePublishedFile`, `handlePublishedSiteRequest` (`/sites/<slug>/`, `<slug>.codeslay.site`, `<slug>.localhost`, verified `customDomain`, agency `customPortalDomain`).
- `deploy-handlers.ts` (`178`L) — Exports `handleDeployPost`, `handleGetProjectDeployment`, `handleConnectCustomDomain`, `handleVerifyTls`, `dispatchDeployRequest`.

### Client Store & Publish UI (`app/lib/codeslay/deploy/` & `app/components/codeslay/deploy/`)
- `deploy-client.ts` (`136`L) — Exports `publishModalOpenAtom`, `currentDeploymentAtom`, `openPublishModal`, `closePublishModal`, `fetchProjectDeployment`, `publishProjectRequest`, `connectCustomDomainRequest`.
- `PublishButton.tsx` (`16`L) — Exports `PublishButton` (toolbar trigger).
- `CustomDomainPanel.tsx` (`110`L) — Exports `CustomDomainPanel` (CNAME instructions, DNS verify form, `Verified`/`Pending DNS` badge).
- `PublishModal.tsx` (`190`L) — Exports `PublishModal` (subdomain slug form, live URL + Copy/Open, Custom Domain panel).

---

## 5. White-Label Agency Portal & Client Invites (`< 200` lines/file)

### Backend Agency & Portal Modules (`app/lib/codeslay/agency/`)
- `agency-schema.ts` (`77`L) — Exports `agencies` (incl. `brandColor`), `clientInvites`, `clientFeedback`, `InvitePermission`, `FeedbackStatus`, `WhiteLabelPortalDto`.
- `agency.service.ts` (`132`L) — Exports `AgencyServiceError`, `getAgencyProfile`, `upsertAgencyProfile` (paid-gated, slug/domain/hex `brandColor` checks).
- `invites.service.ts` (`105`L) — Exports `listAgencyInvitesAndFeedback`, `createClientInvite`, `revokeClientInvite`.
- `portal.service.ts` (`140`L) — Exports `PortalServiceError`, `getClientPortalByToken`, `submitClientFeedback` (zero `CodeSlay` references in DTO/errors).
- `agency-handlers.ts` (`185`L) — Exports `handleAgencyProfile`, `handleAgencyInvites`, `handleAgencyInviteDelete`, `handlePortalGet`, `handlePortalFeedbackPost`, `dispatchAgencyRequest`.

### Client Store & Agency/Portal UI (`app/lib/codeslay/agency/` & `app/components/codeslay/agency/`)
- `agency-client.ts` (`120`L) — Exports `agencyModalOpenAtom`, `openAgencyModal`, `closeAgencyModal`, `fetchAgencyDashboard`, `saveAgencyProfileRequest`, `createClientInviteRequest`, `revokeClientInviteRequest`, `fetchClientPortal`, `submitPortalFeedbackRequest`.
- `AgencyButton.tsx` (`16`L) — Header trigger (`Agency Portal`) styled with `.cs-green-pill`.
- `AgencyProfileTab.tsx` (`163`L) & `AgencyInvitesTab.tsx` (`178`L) & `AgencyPortalModal.tsx` (`141`L) — Branding form (incl. `brandColor`), invite link generator/revoker, incoming client feedback list.
- `WhiteLabelPortalView.tsx` (`180`L) & `PortalFeedbackSidebar.tsx` (`101`L) — Standalone white-label portal (`{agencyName} — {projectTitle}`, live preview iframe, slide-over pin/feedback drawer, agency favicon override, dynamic `agency.brandColor` on clean neutral light canvas, zero `CodeSlay` branding).

---

## 6. Visual Identity, Brand Tokens & Logos
- `app/styles/codeslay-theme.css` (`153`L) — Warm Editorial Light-Mode CSS variables (`--cs-bg-canvas: #FAF6F1`, `--cs-bg-surface: #FFFFFF`, `--cs-bg-subtle: #F2ECE4`, `--cs-border-subtle: #E5DFD7`, `--cs-brand-green: #235451`, `--cs-brand-accent: #EC5D3D`, `--cs-brand-accent-hover: #D94E2F`, `--cs-text-primary: #141615`, `--cs-text-muted: #5C5E5C`), utility classes (`.cs-prompt-card`, `.cs-cta-button`, `.cs-green-pill`, `.cs-voice-btn`, `.cs-workbench-shell`, `.cs-workbench-toolbar`, `.cs-visual-edit-active`, `.cs-inspector-card`, `.cs-inspector-outline`, `.cs-modal-surface`, `.cs-card-warm`, `.cs-input-warm`, `.cs-input-surface`, `.cs-badge-green`, `.cs-text-muted`, `.cs-border-divider`, `.cs-sidebar-shell`, `.cs-sidebar-header`, `.cs-sidebar-footer`, `.cs-sidebar-item`, `.cs-sidebar-item-active`), and default canvas/text styling.
- `app/components/codeslay/theme/CodeSlayIcon.tsx` (`37`L) & `CodeSlayLogo.tsx` (`82`L) — Official SVG mark & wordmark using exact `assets/icons/` paths and CSS color variables (`--cs-text-primary`, `--cs-brand-accent`).
- `public/favicon.svg`, `public/favicon.ico` & `public/codeslay-icon.svg` — Transparent-background two-tone browser tab icon (`#141615` C-ring + `#EC5D3D` chevrons) & Apple touch icon derived from `assets/icons/CodeSlay-Icon.svg`.
- Restyled UI surfaces: `BaseChat.tsx`, `ChatBox.tsx`, `SendButton.client.tsx`, `SpeechRecognition.tsx`, `ExamplePrompts.tsx`, `StarterTemplates.tsx`, `Slider.tsx`, `Workbench.client.tsx`, `Preview.tsx`, `PublishButton.tsx`, `Inspector.tsx`, `InspectorPanel.tsx`, `public/inspector-script.js`, sidebar drawer (`Menu.client.tsx`, `HistoryItem.tsx`, `SettingsButton.tsx`, plus explicit `@iconify-json/ph` & `svg-spinners` collections in `uno.config.ts`), plus header pills & CodeSlay modals/drawers (`HeaderAuthPill.tsx`, `AgencyButton.tsx`, `AuthModal.tsx`, `PublishModal.tsx`, `CustomDomainPanel.tsx`, `AgencyPortalModal.tsx`, `AgencyProfileTab.tsx`, `AgencyInvitesTab.tsx`, `VersionHistoryDrawer.tsx`, `OutOfCreditsBanner.tsx`).

---

## 7. Core `bolt.diy` Integration Hooks
- `app/root.tsx` (`183`L) — Links `codeslay-theme.css`, `favicon.svg`, `favicon.ico`, and `codeslay-icon.svg`.
- `app/components/header/Header.tsx` (`66`L) — Imports `CodeSlayLogo`, `AgencyButton`, `AgencyPortalModal`, `HeaderAuthPill`, Warm Editorial `#FAF6F1` background + `#E5DFD7` bottom border, mounts `<CodeSlayLogo />`, `<AgencyButton />`, `<HeaderAuthPill />`, and `<AgencyPortalModal />`.
- `app/components/workbench/Workbench.client.tsx` (`628`L) — Imports `VersionHistoryDrawer`, `PublishButton`, `PublishModal`, `useCloudProjectSync`, `openVersionHistory`, `"History / Rollback"` & `<PublishButton />` toolbar buttons, `<VersionHistoryDrawer />`, `<PublishModal />`.
- `app/components/chat/Chat.client.tsx` (`1407`L) — Imports auth/credits policy (`L14-L25`), `x-codeslay-edit-type` transport header (`L317-L320`), post-turn `chargeTurnCreditsAndSnapshot` (`L435`), `401`/`402` error handling (`L924-L945`), pre-send `401`/`402` check (`L1093-L1120`).
- `app/components/chat/BaseChat.tsx` (`565`L) — Imports `useWhisperRecorder` & `OutOfCreditsBanner` (`L31-L32`), `useWhisperRecorder` hook (`L149-L171`), `"Build with CodeSlay"` heading (`L367-L372`), `<OutOfCreditsBanner />` (`L431`), passes `onSendVisualEditPrompt` (`L527`).
- `app/lib/persistence/useChatHistory.ts` (`805`L) — Imports `syncCurrentProjectToCloud` (`L21`), auto-syncs snapshot after `takeSnapshot` (`L717-L723`).
- `vite.config.ts` (`271`L) — Registers `codeslayAuthBridgePlugin()` (`L7`, `L216`).
- `app/lib/runtime/action-runner.ts` (`840`L, `L5`, `L318`, `L344`) & `app/utils/shell.ts` (`483`L, `L5`, `L325`) — Dev-only WebContainer Vite AST plugin runtime (`ensureCodeslayViteRuntime`).
- `app/lib/codeslay/ai-provider-config.server.ts` (`191`L), `ai-provider-config.spec.ts` (`174`L) & `app/components/codeslay/AdminManagedUi.spec.tsx` (`80`L) — Admin-managed server AI provider/model resolution (`CODESLAY_DEFAULT_PROVIDER`, `CODESLAY_DEFAULT_MODEL`, `CODESLAY_FALLBACK_PROVIDER`, `CODESLAY_FALLBACK_MODEL`), auto-detection from server env keys, fallback runner, cookie/override stripping across `api.chat.ts`, `api.models.ts`, `api.llmcall.ts`, `api.enhancer.ts`, and `api.check-env-key.ts`, plus removal of user-facing provider/model/API-key UI from `ChatBox.tsx`, `ControlPanel.tsx`, and `default-tab-config.ts`.
