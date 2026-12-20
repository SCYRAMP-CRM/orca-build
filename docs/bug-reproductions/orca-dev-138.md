# Orca Dev item 138

Status is **Planned** for the private Windows candidate based on Build `6d8ecdea`. Live verification is still required.

## Features

- Open the registered primary Home from Home Chat. When the owner has no Home, create a separate empty conversation in the agent's folder, even if an ordinary chat already occupies it.
- Preserve the ordinary chat, its draft, title, history and pending work. Keep each extra Home and Floor independently selectable. Add Home Chat remains the explicit way to add a parallel Home.
- Report an unavailable Home and permit retry. Opening Home never starts a turn, resets a chat, moves work or starts a merge.

## Moving Parts

- The sidebar and Chats panel route an unmade Home row to `openBotHomeTab`. A regular workspace click still restores its last selection. The renderer asks the bot's host, refreshes chat rows after registration and yields to later navigation.
- The host resolves the caller's account through `bots.chat.open`. The Agents page uses `agents.chat.open` with the instance ID. Both paths check authority and use the same per-person lock. A missing record behind a saved ID is unavailable.
- On a confirmed null owner pointer, the controller persists `pendingOwnerHomeId`. The host creates the session at rest without a tab, checks the record and owner workspace, commits `chatSessionId` and `chatAgent`, clears the reservation and publishes the tab. A retry uses the same reservation or the committed pointer.
- The normal Agents page and runtime snapshot read the committed pointer as the main Home. Parallel Home, lead, worker and merge records retain their existing identities. The general one-chat admission rule stays in force.
