<div align="center">

<img src="build/icon.png" width="96" alt="Ícone do Revela">

# Revela

**Solte uma pasta de fotos. O Revela escolhe as melhores, edita cada uma e deixa você ajustar à mão.**

[![Versão](https://img.shields.io/github/v/release/AnaLuizaClaver/revela?label=vers%C3%A3o&color=f5c02c)](https://github.com/AnaLuizaClaver/revela/releases/latest)
![Windows e Mac](https://img.shields.io/badge/Windows%20%7C%20Mac-444)

[Baixar para Windows](https://github.com/AnaLuizaClaver/revela/releases/download/v1.0.1/Revela-1.0.1-win-x64.exe) ·
[Baixar para Mac M1 ou mais novo](https://github.com/AnaLuizaClaver/revela/releases/download/v1.0.1/Revela-1.0.1-mac-arm64.dmg) ·
[Baixar para Mac Intel](https://github.com/AnaLuizaClaver/revela/releases/download/v1.0.1/Revela-1.0.1-mac-x64.dmg)

</div>

![Tela do Revela com as fotos escolhidas](docs/escolhidas.jpg)

Tudo roda no seu computador: as fotos não são enviadas para a internet e os arquivos originais nunca são alterados.

## O que ele faz

- **Escolhe.** Junta as fotos parecidas e fica com a melhor de cada grupo, olhando foco, luz, olhos abertos e sorriso. Você pode trocar qualquer escolha.
- **Edita.** Ajusta luz, cor e detalhe conforme a necessidade de cada foto, com controle da força da edição e estilos prontos.
- **Deixa você mexer.** O painel manual tem luz, cor, detalhe, corte, giro, desfazer e refazer.
- **Exporta.** Salva cópias em JPG ou PNG, no tamanho original ou menor.

Abre JPG, PNG, WebP, TIFF, AVIF, HEIC e RAW (CR2, CR3, NEF, ARW, DNG, RAF e outros).

| As que ficaram de fora, com o motivo | O painel de edição |
| --- | --- |
| ![Fotos descartadas](docs/fora.jpg) | ![Painel de edição](docs/editor.jpg) |

## Instalar

O app não tem assinatura digital paga, por isso o sistema mostra um aviso na primeira vez.

**Windows:** abra o instalador. Se aparecer "O Windows protegeu o computador", clique em *Mais informações* e depois em *Executar assim mesmo*.

**Mac:** abra o arquivo, arraste o Revela para Aplicativos e tente abrir. Depois vá em *Ajustes do Sistema > Privacidade e Segurança* e clique em *Abrir Mesmo Assim*.

## Atalhos no editor

| Tecla | Ação |
| --- | --- |
| ← → | Foto anterior / próxima |
| P | Escolher ou tirar a foto |
| \ (segurar) | Ver o original |
| Ctrl+Z / Ctrl+Shift+Z | Desfazer / refazer |
| Roda do mouse, dois cliques | Aproximar |
| Esc | Voltar |

## Limites conhecidos

- **RAW:** usa a imagem JPG que a câmera guarda dentro do arquivo, não os dados brutos do sensor. Em algumas câmeras ela é menor que a foto original. Só foi testado com um RAW simulado.
- **Mac Intel:** o app abre, mas a escolha e a edição ainda não foram testadas nesse tipo de Mac.
- **Escolha:** foi calibrada com fotos de teste. De vez em quando uma foto ruim passa, então vale conferir.
- Não faz retoque de pele nem remove objetos.

## Para desenvolver

Precisa do [Node.js](https://nodejs.org) 24.

```
npm install
npm start
npm test
npm run dist:win    # no Windows
npm run dist:mac    # em um Mac
```

| Onde | O que tem |
| --- | --- |
| `src/main` | Arquivos, leitura e análise das fotos |
| `src/ui/lib/selecao.js` | Escolha das melhores |
| `src/ui/lib/ajustes.js` | Edição automática e estilos |
| `src/ui/lib/motor.js` | Processamento da imagem |
| `src/ui/app.js` | Telas |

Para lançar uma versão, mude o número em `package.json` e envie uma tag igual (`v1.0.1`, por exemplo). O GitHub testa, gera os instaladores e publica.

## Créditos

Feito com [Electron](https://www.electronjs.org) (MIT), [sharp](https://sharp.pixelplumbing.com) (Apache 2.0, com libvips em LGPL 3.0), [Human](https://github.com/vladmandic/human) (MIT), [libheif-js](https://github.com/catdad-experiments/libheif-js) (LGPL 3.0), [heic-decode](https://github.com/catdad-experiments/heic-decode) (ISC), [exifr](https://github.com/MikeKovarik/exifr) (MIT) e a fonte [Archivo](https://github.com/Omnibus-Type/Archivo) (OFL 1.1).

As fotos das telas são de uso livre e vêm do [scikit-image](https://scikit-image.org).
