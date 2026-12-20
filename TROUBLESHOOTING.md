# Troubleshooting

| Symptom | What to check |
| --- | --- |
| Node.js or npm missing | Reopen the terminal after installing Node.js. Run CHECK_REQUIREMENTS.bat. |
| npm ci fails | Check registry connectivity, workspace folder permissions and the Node version. Run npm ci from the root. |
| Backend environment missing | Follow START_HERE.md and use the supplied backend example file. |
| Local API cannot start | Check the terminal error, database availability and the configured port. |
| Database transactions unavailable | Use a MongoDB replica set or appropriate sharded deployment. |
| Browser cannot open the app | Wait for Vite to report the local URL. Default frontend port is 5173 and backend port is 8787. |
| Readiness unavailable | Check whether the Express process can connect to the approved database. |
| Cover not displayed | Confirm the book was saved and check the upload result. MongoDB is the default store. |
| Mail not received | Preview mode writes local email files. Live SMTP is optional and unverified. |
| Chief account unavailable | Fresh-database initial Chief provisioning is a separate prerequisite. Contact the authorized project maintainer. |

Use the commands in INSTALL_WINDOWS.md. The existing project reports and Phase 11 progress document distinguish local checks from unresolved production verification.
