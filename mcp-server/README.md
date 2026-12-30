# MKS Cleaning Operations — Claude MCP Server

This MCP server connects **Claude** directly to your MKS Cleaning Operations Firestore database (`ai-studio-23d41264-d2a4-4f0c-bc0f-cf26b21121bc`).

## Included Tools (12)
- `get_system_overview` — Live summary of tasks, overdue counts, client issues, areas & machines
- `list_tasks` — List/filter scheduled task occurrences
- `create_task` — Create a new task occurrence (+ audit log)
- `update_task_status` — Update status, assignee, remarks, or reschedule (+ audit log)
- `bulk_complete_previous_tasks` — **Safe preview by default (`confirm=false`)**; applies `LEGACY BULK COMPLETION` only when `confirm=true`
- `list_areas_and_inspections` — List operational areas & daily inspections
- `record_area_check` — Record daily area inspection (`supervisorChecks`) *(requires `FIREBASE_SERVICE_ACCOUNT_JSON`)*
- `list_client_issues` — List Client Issue Reports (`CIR-YYYY-XXXX`)
- `issue_client_report` — **Safe preview by default (`confirm=false`)**; creates official report only when `confirm=true`
- `update_client_issue_status` — Update status & append timeline entry without overwriting history
- `list_adhoc_tasks` — List AD-HOC tasks *(requires `FIREBASE_SERVICE_ACCOUNT_JSON`)*
- `create_adhoc_task` — Create AD-HOC task (`ADH-YYYY-XXXX`) with timeline *(requires `FIREBASE_SERVICE_ACCOUNT_JSON`)*

---

## Option 1: Connect via Vercel Remote HTTP (`/api/mcp`) — Recommended

1. Push the updated repo to GitHub so Vercel redeploys.
2. In **Vercel → Project Settings → Environment Variables**, add:
   - `MCP_API_KEY` — Generate a long random secret string (do **not** commit it to GitHub!).
   - *(Optional, for Area Checks, AD-HOC tasks & audit logs)* `FIREBASE_SERVICE_ACCOUNT_JSON` — Firebase Admin service account JSON string.
3. Redeploy on Vercel.
4. Connect in **Claude Code** or any HTTP MCP client:
   ```bash
   claude mcp add --transport http mks-ops https://mks-supervisor.vercel.app/api/mcp \
     --header "Authorization: Bearer YOUR_MCP_API_KEY"
   ```
   *(Endpoint health check: `GET https://mks-supervisor.vercel.app/api/mcp`)*

---

## Option 2: Connect via Claude Desktop (Local Stdio)

Add this to your `claude_desktop_config.json` (replace path with your local cloned repo folder):

```json
{
  "mcpServers": {
    "mks-ops": {
      "command": "npx",
      "args": ["tsx", "mcp-server/index.ts"],
      "cwd": "/path/to/Mks-supervisor",
      "env": {
        "FIREBASE_SERVICE_ACCOUNT_JSON": ""
      }
    }
  }
}
```
*(Leave `FIREBASE_SERVICE_ACCOUNT_JSON` empty if you only need open-rules collections like Tasks, Areas, and Client Issue Reports; fill it in locally only if you want Area Checks and AD-HOC Tasks too. Never commit it to GitHub.)*
