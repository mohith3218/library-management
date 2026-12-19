# Architecture

Source revision 539bf0af0330b9a4ac8b9e28b2b9a5245bfd1023 on phase-9-finalization.

React and React Router run through Vite. Axios calls Express. Mongoose connects to MongoDB, Socket.IO signals committed changes, and Tailwind builds CSS. Express serves frontend/dist when present. Development Vite proxies the API and socket paths. School-independent LibFlow 360 branding and all four roles are preserved.

| Layer | Source |
|---|---|
| Browser entry and route tree | frontend/src/main.jsx, router.jsx |
| App shell | frontend/src/routes/app.jsx |
| API client | frontend/src/integrations/library-api.js |
| HTTP server and application | backend/src/server.js, app-base.js |
| Library routes and controller | backend/src/routes/library-routes.js, controllers/library-controller.js |
| Services | backend/src/services/library-service.js |
| Repositories | backend/src/models/mongo-*-repository.js |
| Models | backend/src/models/mongo-models.js, supporting-models.js |
| Mongo connection | backend/src/config/mongo.js |
| Realtime | backend/src/realtime/, frontend/src/integrations/library-socket.js |
| Jobs and mail | backend/src/jobs/, services/library-mail.js |
| Covers | backend/src/services/book-covers.js, cover-storage.js |
| PWA | frontend/public/manifest.webmanifest, sw.js |

The backend README and Phase 4 report describe JWT and bcrypt authentication. Staff and member dashboards share a route. Browser notifications cause REST refreshes. Optional mail and Cloudinary have external dependencies. See ../diagrams/ for architecture illustrations. Full current regression and clean installation remain open.
