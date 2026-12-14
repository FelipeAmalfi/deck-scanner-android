# Mana: experimento CollectorVision no Android

Este build optativo substitui o reconhecimento por OCR + busca durante o scan ao vivo. O pipeline nativo usa Cornelius para achar os cantos, corrige a perspectiva e executa Milo no ONNX Runtime Android. A comparação vetorial usa o catálogo Scryfall-MTG de 109.711 referências de 09/07/2026, dentro do APK. Nenhuma imagem da câmera sai do aparelho. Uma carta aceita precisa aparecer em dois quadros consecutivos; não é salva automaticamente. O botão **Revisar** busca dados de impressão no Scryfall; a lista da sessão e o reconhecimento visual não precisam de conexão. Com a internet desligada, é possível escanear e adiar os detalhes até conectar.

Este experimento não modifica os catálogos ou os modelos de terceiros. Os limiares são provisórios. O aparelho ainda precisa ser testado com cartas reais, inclinação, foils e sleeves. Uma edição sugerida pela proximidade visual aparece primeiro na revisão, mas nunca é escolhida automaticamente.

## Compilar

Requer Android SDK API 35, build-tools 35.0.0, JDK, zip/unzip e curl. A variante com modelo contém bibliotecas nativas ARM64 e x86_64, não ARM 32-bit.

```sh
bash scripts/prepare-collectorvision.sh /tmp/mana-cv-deps
ANDROID_HOME=/caminho/android-sdk CV_DIR=/tmp/mana-cv-deps bash scripts/build-collectorvision-preview.sh
```

Sem `CV_DIR`, o pacote não inclui os modelos ou bibliotecas do experimento e usa o scanner anterior. Os recursos são fixados por SHA-256. Se o manifesto da demo mudar e os arquivos publicados não corresponderem mais aos hashes, o script falha em vez de misturar catálogo e modelos.

## Origens e licenças

- CollectorVision: [código, versão de referência](https://github.com/HanClinto/CollectorVision/tree/5b562f4ec62fed6938891c4f2209426ff5a07c0a), [licença AGPL-3.0 e opções do autor](https://github.com/HanClinto/CollectorVision/blob/5b562f4ec62fed6938891c4f2209426ff5a07c0a/COMMERCIAL_LICENSE.md). Modelos [Milo](https://huggingface.co/HanClinto/milo) e [Cornelius](https://huggingface.co/HanClinto/cornelius). O pacote traz a licença do projeto e o código-fonte deste experimento acompanha a entrega.
- ONNX Runtime 1.24.3: [código](https://github.com/microsoft/onnxruntime/tree/v1.24.3), licença MIT e avisos de terceiros incluídos.
- O código do Mana original não foi relicenciado. Antes de publicar o APK combinado para terceiros, alinhar com o dono do Mana a licença de distribuição e as obrigações de fornecimento do código-fonte. Este APK é para teste privado, não uma release pública.

## Teste no aparelho

Compare com o APK anterior. Em **Adicionar → Escanear ao vivo**, tente cinco cartas comuns e cinco difíceis (título coberto, foil ou reflexo, sleeve, ângulo) e repita em modo avião. Compare tempo até a vibração, acerto da carta e da edição. Não conte a busca de metadados em **Revisar** como reconhecimento. Verifique que manter a carta parada não duplica e que uma troca de carta é detectada.

## Verificação automatizada

`tests/CvCatalogSearchTest.java` cobre duplicatas por identidade, rejeição de empate entre cartas distintas e decodificação FP16. O teste de fumaça `python tests/collectorvision_smoke.py /tmp/mana-cv-deps /caminho/CollectorVision/examples/images` usa imagens do autor em CPU e inclui título coberto e fundo vazio.

### Regressão de distância e estado da câmera

Execute o teste de fumaça com `--guide`. As três cartas do autor são inseridas em um quadro vertical com metade da largura da moldura. O teste confirma que o quadro inteiro não as aceita, que o recorte com margem as reconhece e que o recorte vazio não é aceito. `node --test tests/*.test.cjs` também cobre a espera da câmera, a confirmação em dois quadros e a ausência de duplicatas enquanto a carta fica parada. Esses testes não substituem a validação da câmera nem medem a velocidade no telefone.

Para instalar uma variante de diagnóstico ao lado da versão anterior, compile com `MANA_DIAGNOSTIC=1`; o nome será **Mana Scanner Teste**. A tela informa separadamente se aguarda a câmera, se ainda está buscando ou se encontrou uma possível carta. Os logs locais usam a tag `ManaCV` e não contêm imagens da câmera.
