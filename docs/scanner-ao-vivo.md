# Scanner ao vivo — primeiro recorte

O Scanner abre a câmera traseira diretamente no app. A pessoa alinha uma carta no guia em pé, sem apertar o disparador. A sessão só considera uma leitura quando a arte da carta passa pelo limiar e pela margem de similaridade visual em dois quadros consecutivos. A mesma carta parada no quadro não aumenta o total; “Nova cópia” permite rearmar manualmente. Na revisão, confirmar coleção, número e foil antes de salvar. A vitrine, o formato dos backups e as exportações do MVP não foram migrados.

## Reconhecimento e limites

- O OCR local em português e inglês serve para achar candidatas no Scryfall. A decisão de aceitar vai pela comparação visual local com a arte das candidatas. Não há cadastro visual de todas as cartas nesta versão: sem ler o título de uma carta nova, ela pode não ser reconhecida. Artes recentes em cache podem ser reconhecidas sem reler o nome.
- Os quadros da câmera ficam na memória do aparelho; são enviados ao Scryfall somente termos da busca, não as imagens. A descoberta de candidatas e das imagens de referência exige rede. O cache é temporário, por sessão do app.
- A comparação usa a região onde fica a arte no leiaute padrão. Full-art, showcases, cartas inclinadas e cartas com foil forte ainda precisam de validação. Nem toda versão de uma carta cabe na primeira página de resultados ou no limite de artes consultadas por carta. Se a impressão não estiver disponível, mantenha a busca manual como alternativa.
- Na referência do [ManaBox](https://manabox.app/guides/scanner/faq/), a mesma arte pode aparecer em várias versões; o app oferece escolha manual da impressão. Não tratamos uma coincidência de arte como prova de edição, idioma ou preço.
- A [Ximilar](https://docs.ximilar.com/collectibles/recognition) oferece identificação por imagem de MTG via API comercial. A integração exigiria avaliação de planos, latência e envio de fotos. Este PR não a usa.
- Para reduzir a dependência de OCR, o próximo passo é comparar um índice visual pré-calculado por edição com uma amostra de fotos reais antes de ampliar para todo o catálogo. O [Scryfall recomenda dados em lote](https://scryfall.com/docs/faqs/i-m-having-trouble-accessing-the-scryfall-api-or-i-m-blocked-17) para esse volume.

## Arquitetura

A separação entre a câmera nativa, estado da sessão, comparação visual e cadastro de cartas usa as responsabilidades descritas no [AndroidCore](https://github.com/FelipeAmalfi/AndroidCore) e exemplificadas no [UrlShortenerTest](https://github.com/FelipeAmalfi/UrlShortenerTest), sem migrar de uma vez o MVP em Java e WebView para Compose.

## Teste manual no Android

1. Em **Adicionar → Escanear ao vivo**, negue a permissão: o app deve explicar o bloqueio e permitir busca manual. Depois conceda a permissão.
2. Aponte para uma carta sem reflexos, inteira dentro do guia. Confira que não há clique de disparo e que há uma vibração no reconhecimento. Mantenha a carta no quadro para verificar que não duplica.
3. Passe para uma carta diferente e tente **Nova cópia** com a mesma carta. As quantidades devem corresponder às leituras aceitas.
4. Aponte para uma mesa vazia e teste uma carta com reflexo. Não deve inventar uma impressão. Confira a recuperação com boa luz e a busca manual.
5. Escaneie uma carta cuja mesma arte aparece em duas edições. Em **Revisar**, nenhuma edição deve vir selecionada; escolha a impressão e acabamento. Salve e confira coleção e exportação. Só será salvo o que tiver edição confirmada.
6. Saia e volte, gire a tela e teste a reabertura da câmera. Confira também em um aparelho físico com cartas em português e inglês.

Teste automatizado da comparação visual: `node --test tests/art-match.test.cjs`.
