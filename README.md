# SNDJ · Sistema do Bar do João

PDV para bar e restaurante: pedidos por mesa, cozinha em tempo real, pagamento (dinheiro com troco, cartão, Pix com QR Code, fiado, vale), divisão de conta, taxa de serviço, relatórios do dia e equipe com login por e-mail e senha.

- **Site (computador):** https://promolandia0-ops.github.io/sndj/
- **App Android (APK):** aba *Releases* → `SNDJ.apk`

Site e app usam o mesmo banco (Firebase), então tudo fica conectado: o garçom lança no celular e o pedido aparece na hora no computador e na cozinha.

## Publicar e configurar

Siga [o guia de implantação](PUBLICAR.md) para configurar o Firebase, cadastrar
o primeiro gerente e ativar o GitHub Pages e o build do Android.
O repositório pode ser público, mas nunca envie a chave de assinatura nem suas
senhas para o repositório.

## Primeiro uso

1. Entre no site com o e-mail autorizado durante a implantação.
2. Preencha os dados do bar.
3. Em **Equipe**, cadastre garçons e cozinha com e-mail e senha.

## Funções

| Função  | Vê |
|---------|----|
| Gerente | tudo |
| Garçom  | Pedidos, Mesas, Cozinha |
| Cozinha | fila da Cozinha |

## Observações

- Imprimir funciona no site (computador com impressora instalada, inclusive térmica pelo driver do Windows). No celular, use *Copiar conta* ou *WhatsApp*.
- Não emite nota fiscal (NFC-e).
- Plano gratuito do Firebase: 50 mil leituras e 20 mil gravações por dia.
