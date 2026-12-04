# Publicar o SNDJ

## 1. Firebase na conta Google do dono
1. Crie um projeto com nome **sndj**. O identificador do projeto pode ter sufixo.
2. Ative **Authentication → E-mail/senha** (não link por e-mail). Crie o
   Firestore em modo produção, na região **southamerica-east1** (São Paulo).
3. Publique as regras do arquivo `firestore.rules`. Se usar a CLI autenticada:
   `firebase deploy --only firestore:rules --project ID_DO_PROJETO`.
4. Registre um app Web. Coloque a configuração Web em
   `www/firebase-config.js` como `window.SNDJ_FIREBASE = { ... };`.
   Execute `node scripts/check-firebase.cjs`. Somente a configuração pública
   do app Web vai no código; nunca inclua chave de conta de serviço.
5. Em Authentication, adicione `promolandia0-ops.github.io` aos domínios
   autorizados. Em **Users**, crie a conta inicial do dono. Use uma senha
   exclusiva e deixe o dono redefinir pelo app, se necessário. Copie o UID.
6. No console do Firestore, crie `staff/UID_DO_DONO` com os campos `name`,
   `email` e `role` (textos; `role` exatamente `gerente`).
   Não preencha `config/main` manualmente. O gerente o configura ao entrar.

## 2. GitHub e assinatura
1. Crie o repositório público `promolandia0-ops/sndj`. Uma opção é criá-lo
   com README, ativar **Settings → Pages → Source: GitHub Actions** e então
   copiar os arquivos deste pacote para o repositório, preservando
   `.github/workflows/build.yml`. Se já existir código, não sobrescreva sem
   verificar o que está instalado e publicado.
2. Provisione uma chave de assinatura de lançamento, mantendo cópia segura.
   Se já houver um APK instalado, confirme a chave usada antes de trocar a
   assinatura: o Android pode exigir desinstalação para mudar de chave.
3. Em **Settings → Secrets and variables → Actions**, salve
   `APK_KEYSTORE_BASE64` (arquivo da chave em Base64, sem quebras),
   `APK_KEYSTORE_PASSWORD`, `APK_KEY_ALIAS` e `APK_KEY_PASSWORD`. Não coloque
   nenhum deles no Git, no chat ou no JS. O ZIP preparado não contém chaves.
4. Publique os arquivos na branch `main` ou execute **Actions → Site e APK**.
   Em **Actions**, confirme o sucesso de ambos os jobs. A URL esperada é
   `https://promolandia0-ops.github.io/sndj/`. O APK assinado fica em
   **Releases**, arquivo `SNDJ.apk`.

## 3. Verificar
- Abra o link publicado em janela anônima: deve aparecer login, sem acesso
  aos dados. Entre como gerente e configure o bar.
- Instale o APK pelo link da release. Entre com uma conta de garçom, crie
  um pedido de teste, confirme que aparece na cozinha pelo site e remova
  o pedido depois. Verifique também a recuperação de senha.
