# Deck Scanner Android • Mana

MVP local em português. Veja TESTES.md para instalação e testes de aceitação.

## Build de teste

Com JDK 17, zip e Android SDK (platforms Android 35, Build Tools 35.0.0), configure ANDROID_HOME e execute ./build.sh na raiz. O resultado é Mana.apk. A chave de desenvolvimento fica fora do projeto em ~/.mana-debug.jks. Use a mesma chave para atualizar sem desinstalar. Não publique essa assinatura na loja.

## Componentes

- src/Main.java integra WebView, câmera do sistema e seletor de documentos. Photo.java concede acesso temporário ao arquivo de captura em cache.
- assets/app.js implementa a coleção, OCR, buscas Scryfall e exportações. O armazenamento local do WebView tem limite de espaço. Salve backups em JSON. Não há serviço de sincronização.
- A imagem é processada localmente. As pesquisas e o carregamento de imagens usam a rede. A seleção de edições usa impressões inglesas em papel. Traduções podem vir de outra edição. Valores em USD são instantâneos do Scryfall. A versão não cobre tratamentos etched ou todas as variantes regionais.
- OCR local com Tesseract.js 5.1.1, tesseract.js-core 5.1.1 e dados eng/por 4.0.0_best_int de @tesseract.js-data 1.0.0. Distribuições via npm/jsDelivr, licença Apache 2.0 e avisos em assets/ocr.
- Dados e imagens do Scryfall. Magic the Gathering pertence à Wizards of the Coast. Aplicativo independente sem afiliação oficial.

## Próximos testes

Verificar câmera física, leitura sob iluminação variável, importações externas e volumes grandes antes de substituir o armazenamento por SQLite. Manter os IDs do Scryfall ao migrar.
