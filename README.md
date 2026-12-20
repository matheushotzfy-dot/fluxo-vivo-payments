# CoinPag

Gateway de pagamentos: site e painel em React (Vite, TypeScript, Tailwind), backend em Supabase.

Hoje o projeto roda no Lovable. Para rodar num servidor próprio, com o Supabase instalado nele, o passo a passo está em
[deploy/LEIA-ME.md](deploy/LEIA-ME.md), e o levantamento do que existe em produção em
[deploy/INVENTARIO.md](deploy/INVENTARIO.md).

O site lê o endereço do backend e o do próprio site de variáveis na hora do build:

| Variável | Para quê |
| --- | --- |
| `VITE_SUPABASE_URL` | endereço do backend (obrigatória) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | chave pública do backend (obrigatória) |
| `VITE_SITE_URL` | endereço do site, para prévia de link, sitemap e robots (opcional; padrão: o domínio atual) |

Regras e decisões de cada tela estão em [AGENTS.md](AGENTS.md).

---

O texto abaixo é o original do Lovable e vale enquanto o projeto estiver lá.

# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/features/custom-domain#custom-domain)
