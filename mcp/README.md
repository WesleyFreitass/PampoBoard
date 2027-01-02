# Pampo Board MCP Server

Servidor **Model Context Protocol (MCP)** completo para o **Pampo Board**, permitindo que agentes de IA (Antigravity, Claude Desktop, Cursor, Windsurf, etc.) criem, leiam, editem, organizem e colaborem em quadros visuais em tempo real via API REST com delta sync seguro.

## Recursos Inclusos

- **40 Tools** cobrindo 100% da API e dos recursos do Pampo Board:
  - **Saúde & Autenticação (6):** `health_check`, `auth_status`, `auth_login`, `auth_register`, `auth_me`, `auth_update_profile`
  - **Workspaces & Colaboração (9):** `list_workspaces`, `create_workspace`, `update_workspace`, `delete_workspace`, `list_workspace_members`, `create_workspace_invite`, `revoke_workspace_invite`, `join_workspace`, `remove_workspace_member`
  - **Leitura, Busca & Analytics (6):** `get_board`, `get_board_version`, `get_board_summary`, `search_cards`, `get_card`, `get_shared_board`
  - **Cards & Layout (11):** `create_card`, `create_cards_batch`, `update_card`, `delete_cards`, `move_cards`, `duplicate_card`, `toggle_checklist_item`, `update_table_card`, `update_column_card`, `trigger_live_card`, `auto_layout_cards`
  - **Zonas / Frames (3):** `create_zone`, `update_zone`, `delete_zones`
  - **Conexões / Setas (3):** `create_connection`, `update_connection`, `delete_connections`
  - **Upload de Mídia (2):** `upload_image_base64`, `upload_image_file`
- **3 Resources:**
  - `pampoboard://workspaces`
  - `pampoboard://workspace/{workspaceId}`
  - `pampoboard://workspace/{workspaceId}/summary`
- **3 Prompts:**
  - `create-project-board`
  - `summarize-board`
  - `organize-board`

## Instalação & Build

```bash
cd mcp
npm install
npm run build
```

Ou a partir da raiz do projeto:

```bash
npm run mcp:build
```

## Variáveis de Ambiente

| Variável | Obrigatória | Descrição |
| :--- | :---: | :--- |
| `PAMPO_API_URL` | Não | URL base da instância do Pampo Board (padrão: `https://pampoboard.pampo.tech`). Para uso local: `http://localhost:3000` ou `http://localhost:3110`. |
| `PAMPO_TOKEN` | Opcional* | Token JWT de autenticação (se informado, dispensa email/senha). |
| `PAMPO_EMAIL` | Opcional* | E-mail da conta Pampo Board para login automático (com re-login automático se o token expirar). |
| `PAMPO_PASSWORD` | Opcional* | Senha da conta Pampo Board (usada junto com `PAMPO_EMAIL`). |
| `PAMPO_GITHUB_USERNAME` | Opcional* | Alternativa de login rápido via GitHub username (`/api/auth/github`). |

*\*Também é possível não configurar credenciais no JSON e autenticar durante a sessão usando a tool `auth_login`.*

## Configuração em Clientes MCP

### Antigravity / Claude Desktop / Cursor (`mcp_config.json` / `claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "pampoboard": {
      "command": "node",
      "args": ["C:/Users/wesle/Documents/Pampo Board/mcp/dist/index.js"],
      "env": {
        "PAMPO_API_URL": "https://pampoboard.pampo.tech",
        "PAMPO_EMAIL": "seu-email@exemplo.com",
        "PAMPO_PASSWORD": "sua-senha"
      }
    }
  }
}
```

## Destaques Técnicos

- **Delta Sync Seguro:** Todas as mutações enviam `POST /api/boards/:workspaceId/sync` usando o protocolo delta (`deleted: { cards, connections, zones }`), incrementando `syncVersion` para atualização em tempo real no navegador (polling de 1s) sem nunca sobrescrever edições de colaboradores.
- **Todos os 10 Tipos de Card:** Suporte nativo a `note`, `sticky`, `text`, `checklist`, `live`, `media` (imagem, áudio, 3D Three.js), `link`, `table`, `column` e `board` (sub-quadros aninhados).
- **Posicionamento e Portas Inteligentes:** Posicionamento automático sem sobreposição quando `x`/`y` são omitidos, inferência automática das melhores portas (`top`/`right`/`bottom`/`left`) ao conectar cards e criação atômica de quadros completos em uma única chamada (`create_cards_batch`).
