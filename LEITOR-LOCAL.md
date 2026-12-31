# Read X · Leitor local

## Instalar no Brave para macOS

No macOS (testado em Apple Silicon) com Node 22+, npm, Python 3.9+ e [uv](https://docs.astral.sh/uv/), entre na raiz do repositório. A preparação pode baixar dependências e pesos. A execução é offline.

```sh
npm ci --ignore-scripts
npm run build:local
python3 offline/register.py
```

O build fica em `dist/Leitor-local`. O instalador copia a extensão, o processo nativo e as dependências para `~/Library/Application Support/ReadXLocal`. O [Brave no macOS](https://github.com/brave/brave-core/blob/master/app/brave_main_delegate.cc) usa o registro `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/br.readx.local.json`. Só o ID derivado da chave pública do manifesto pode chamá-lo. Após atualizar, clique em recarregar na extensão e recarregue as abas do X. Para remover, retire a extensão do Brave e apague apenas esse registro e a pasta ReadXLocal.

O comando original `build:extension` produz outra edição, com consulta externa. Use **build:local** para esta versão.

## Ativar

1. Abra `brave://extensions`. Ative **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação**. No seletor, pressione ⌘⇧G e cole `~/Library/Application Support/ReadXLocal/Leitor-local`. Pressione Return e selecione a pasta.
3. Confirme que aparece **Read X · Leitor local**, ID `hfliadogcmdpelnhgfaibkgimkmgkind`. Desative **Read X posts** original antes de usar. As duas extensões disputam o mesmo botão e a versão original consulta um serviço externo.
4. Recarregue as abas abertas do X. No menu de extensões, fixe o leitor local para escolher o idioma e o modelo.

## Ouvir

No início do X, no histórico, nas curtidas do histórico ou na página de um post, clique no alto-falante do texto que quer ouvir. O post aberto, as respostas e os demais posts do fio têm controles independentes. Nos reposts do feed, o leitor usa o texto do autor original e ignora o aviso de repost e o cartão de link. Outro clique pausa ou retoma. Durante a preparação, o clique cancela. Escolher outro post interrompe a leitura anterior.

No painel da extensão, escolha **Idioma** e depois **Modelo e voz**. O leitor salva uma escolha por idioma neste navegador e a restaura ao reiniciar.

| Idioma | Padrão | Alternativa |
| --- | --- | --- |
| Português do Brasil | Piper · Faber | Kokoro · Dora |
| Original · inglês | Kokoro · Michael | Piper · LJ Speech |

O Piper tende a começar mais rápido com o modelo já carregado. O Kokoro oferece outra entonação. Os dois funcionam sem internet após a instalação. Para comparar, clique no mesmo post após mudar de voz.

- **Português do Brasil** traduz o texto inglês visível. Posts marcados como português pelo X passam direto para a voz.
- **Original · inglês** lê sem tradução. O texto é o que aparece na página, inclusive quando o próprio X já o traduziu.
- Alterar o idioma ou o modelo interrompe a reprodução. Clique de novo no post para aplicar. Velocidade, posição e legendas ficam no player.
- Espaço pausa ou retoma. ← e → pulam 15 s dentro do áudio disponível. Shift + < e Shift + > mudam a velocidade. C alterna legendas. O botão de ajuda também oferece tema e reprodução automática.

A duração aumenta conforme novos trechos ficam prontos. Sem áudio por cerca de 30 s, o navegador pode encerrar o player. Clique de novo para recomeçar. O leitor não guarda histórico.

## O que fica no Mac

A edição local lê o corpo do post no DOM após clique confiável. Ignora cartões e citações identificáveis. O ID serve para controlar o botão na extensão. Só texto e parâmetros de voz seguem pelo Native Messaging para o processo local. Passar o mouse sobre o botão pode aquecer os modelos com uma frase fixa. O leitor não abre porta de rede. As páginas da extensão têm `connect-src 'none'`. O X continua usando a internet normalmente.

O áudio fica na memória e é enviado ao player em partes. O leitor aplica ganho fixo por voz e limita os picos suavemente, sem alterar o volume do Mac. Nenhuma voz do sistema é usada. Escolhas antigas incompatíveis voltam ao padrão de cada idioma. Só preferências são persistidas. As legendas opcionais aparecem na aba do X em um componente isolado.

Funciona no feed inicial, em `/i/history`, em `/i/history/likes` e nos links diretos `x.com/usuario/status/123`, `x.com/i/status/123` e `x.com/i/web/status/123`, inclusive com parâmetros e ao navegar pelo X ou usar Voltar. Cada post precisa ter texto identificável e controles próprios. O leitor usa um identificador temporário quando a data não traz um link. Páginas de perfil, busca, mensagens e visualizadores de mídia ficam de fora.

Limite de 12 mil caracteres de texto visível por post. Sem OCR, transcrição de vídeo ou busca de partes faltantes. Se houver sinal de corte, abra o post completo antes de clicar. Uma reticência legítima também pode disparar esse aviso. Mudanças no HTML do X podem impedir a captura. A tradução automática pode errar nomes, números ou contexto. Use o original para conferir.

## Testar

```sh
python3 offline/check_host.py
uv venv --python 3.11 .venv
uv pip install playwright==1.66.1
.venv/bin/python offline/check_voices.py
.venv/bin/python offline/check.py
.venv/bin/python offline/check_status.py
.venv/bin/python offline/check_repost.py
npm run models
npm test
```

Se o ambiente .venv já estiver pronto, pule a criação. O teste nativo valida WAV, tamanho das mensagens, negação, números e vocabulário brasileiro. O teste de navegador abre Brave isolado e silencioso com uma página sintética. Bloqueia resolução de nomes externos, intercepta HTTP e verifica reprodução, avanço do tempo, troca de post, legendas, pausa, velocidade, idioma, voz por idioma e preferência antiga. O teste de rotas cobre histórico e curtidas com posts fictícios, link direto, post sem link próprio, respostas, navegação interna, Voltar e páginas sem leitor. O teste de reposts combina seis layouts com e sem aviso de repost e cartão, verifica o conteúdo falado nos dois idiomas e bloqueia contas protegidas, citações e datas com autor incompatível. O teste de vozes troca modelos nos dois idiomas durante a leitura, reinicia o perfil isolado e verifica a reprodução. O instalador reutiliza os pesos originais do Kokoro se estiverem disponíveis na pasta models. Eles ficam no componente nativo, fora da extensão.

## Modelos

- [OPUS-MT da Universidade de Helsinque](https://huggingface.co/Helsinki-NLP/opus-mt-tc-big-en-pt), Tiedemann e Thottingal, 2020. [Conversão CTranslate2 INT8](https://huggingface.co/gabrielsmash/opus-mt-tc-big-en-pt-ct2-int8) sob CC BY 4.0, com token de destino brasileiro `>>pob<<`.
- [Piper](https://github.com/OHF-Voice/piper1-gpl), GPL-3.0, roda localmente. [Faber medium](https://huggingface.co/rhasspy/piper-voices/blob/b35e8d70c72a6e090b48d2886a80bce91d8a9593/pt/pt_BR/faber/medium/MODEL_CARD) usa gravações CC0. [LJ Speech medium](https://huggingface.co/rhasspy/piper-voices/blob/b35e8d70c72a6e090b48d2886a80bce91d8a9593/en/en_US/ljspeech/medium/MODEL_CARD) usa gravações de domínio público. Ambos produzem áudio mono a 22.050 Hz.
- [Kokoro 82M v1.0, conversão ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231), Apache 2.0. O leitor usa o mesmo modelo quantizado e o mesmo Michael do projeto original. [Dora e Michael](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) produzem áudio mono a 24.000 Hz. A fonemização local usa eSpeak NG com pt-br ou en-us e adapta os símbolos para o vocabulário do Kokoro, seguindo a [referência Misaki](https://github.com/hexgrad/misaki/blob/main/misaki/espeak.py). A pronúncia do inglês pode diferir da extensão original, que usava Misaki JS.
- O instalador fixa as revisões e verifica SHA-256 dos pesos, arquivos de voz, configurações e tokenizadores. A licença Apache acompanha a instalação. Consulte as licenças de código, modelos e dados antes de redistribuir o ambiente.
