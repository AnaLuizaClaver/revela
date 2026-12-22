# Revela

Solte uma pasta de fotos. O Revela escolhe as melhores, edita cada uma e deixa você ajustar à mão. Tudo roda no computador; as fotos originais nunca são alteradas.

## Instalar

- **Windows:** abra `dist/Revela-1.0.0-win-x64.exe`. Como o instalador não tem assinatura paga, o Windows pode mostrar "O Windows protegeu o computador": clique em *Mais informações* e depois em *Executar assim mesmo*.
- **Mac com chip M1 ou mais novo:** abra `dist/Revela-1.0.0-mac-arm64.dmg` e arraste o Revela para Aplicativos.
- **Mac com Intel:** use `dist/Revela-1.0.0-mac-x64.dmg`.
- Na primeira abertura, o Mac bloqueia o app sem assinatura: vá em *Ajustes do Sistema > Privacidade e Segurança* e clique em *Abrir Mesmo Assim*.

Para gerar os instaladores de novo: no GitHub, aba *Actions*, *Instaladores*, *Run workflow*.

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

- **RAW:** usa a imagem JPG que a câmera guarda dentro do arquivo, não os dados brutos do sensor. Em algumas câmeras essa imagem é menor que a foto original.
- Edita luz, cor, detalhe e corte. Não faz retoque de pele nem remove objetos.

## Para desenvolver

```
npm install
npm start
npm test
npm run dist:win    # no Windows
npm run dist:mac    # em um Mac
```

Onde fica cada coisa: `src/main` (arquivos, leitura e análise), `src/ui/lib/selecao.js` (escolha), `src/ui/lib/ajustes.js` (edição automática e estilos), `src/ui/lib/motor.js` (processamento da imagem), `src/ui/app.js` (tela).
