# NOEVO STUDIO — site e agendamento online

Site estático (GitHub Pages) + Supabase (banco, login e regras de segurança).

## Páginas

| Página | Para quem | O que faz |
| --- | --- | --- |
| `index.html` | Clientes | Serviços e preços, equipe, estúdio e agendamento com horários livres de verdade |
| `conta.html` | Clientes | Próximos horários, cancelamento (até 2 h antes), histórico, dados e troca de senha |
| `painel.html` | Equipe | Agenda do dia, concluir / faltou / cancelar, folgas e bloqueios, serviços, equipe, horário de funcionamento |
| `redefinir-senha.html` | Todos | Criar senha nova pelo link do e-mail |

`admin.html` só redireciona para `painel.html`.

## Segurança

- Login com **e-mail ou celular + senha**. Cadastro pede nome, celular, e-mail e senha (mín. 8, com letras e números).
- Login por celular: o banco confere a senha e só então libera a entrada; 5 senhas erradas travam o número por 15 minutos.
- Papéis: `client`, `barber`, `admin`. Ninguém consegue mudar o próprio papel.
- Clientes só veem os próprios agendamentos; barbeiros, só a própria agenda; administrador vê tudo.
- Agendamentos só são criados pelo servidor: preço e duração vêm do banco, horário fora do expediente é recusado e o banco impede dois clientes no mesmo horário do mesmo barbeiro.

## Instalação (projeto Supabase novo)

1. Crie a conta e o projeto em <https://supabase.com> (região São Paulo).
2. **SQL Editor → New query**: cole todo o conteúdo de `supabase/setup.sql` e clique em **Run**.
3. **Authentication → Sign In / Providers**:
   - ligue **Confirm email** (o cliente recebe um código de 6 números para confirmar o cadastro);
   - em **Email**: *Email OTP length* = 6, *Minimum password length* = 8, *Password requirements* = letras e números;
   - em **Authentication → Emails → SMTP Settings**, configure um SMTP próprio (veja abaixo) — sem isso o Supabase só entrega e-mails para membros do projeto;
   - em **Authentication → Emails → Templates → Confirm signup**, use `{{ .Token }}` no corpo para enviar o código.
4. **Authentication → URL Configuration**: em *Site URL* coloque `https://iaferreira2209.github.io/noevo-studio/` e adicione a mesma URL com `/**` em *Redirect URLs*.
5. **Project Settings → API**: copie a *Project URL* e a *Publishable key* para `assets/js/config.js`.
6. Abra o site, clique em **Entrar → Criar conta** e crie a sua conta.
7. No SQL Editor, torne a sua conta administradora:
   ```sql
   update public.profiles set role = 'admin' where email = 'SEU-EMAIL-AQUI';
   ```
8. Entre em `painel.html`. Na aba **Equipe** você libera o acesso de cada barbeiro (eles criam a conta no site antes) e liga cada um à própria agenda.

### E-mails (código de confirmação e recuperação de senha)

Use um SMTP próprio em **Authentication → Emails → SMTP Settings**. Opção simples e gratuita: uma conta Gmail da barbearia com *senha de app* (host `smtp.gmail.com`, porta `465`, usuário = o e-mail, senha = a senha de app de 16 letras).

### Entrar com Google

1. No Google Cloud (console.cloud.google.com), crie um projeto e, em **APIs e serviços → Credenciais**, um **ID do cliente OAuth** do tipo *Aplicativo da Web*.
2. Em *URIs de redirecionamento autorizados*, cole a URL de callback mostrada em **Authentication → Sign In / Providers → Google** no Supabase (`https://<projeto>.supabase.co/auth/v1/callback`).
3. Cole o *Client ID* e o *Client Secret* nessa mesma tela do Supabase, ative o provedor e salve.
4. Quem entra pelo Google informa o celular na primeira vez (tela "Quase lá"); o agendamento exige nome e celular.

## Ajustes rápidos

- WhatsApp, Instagram e cidade: `assets/js/config.js`.
- Preços, serviços, barbeiros, fotos e horário de funcionamento: pelo painel, sem mexer no código.
