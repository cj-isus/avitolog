# Страница Авитолога

[Лендинг](https://cj-isus.github.io/avitolog/) · [Демо аренды](https://cj-isus.github.io/avitolog/demo/) · [Карта знаний](https://cj-isus.github.io/avitolog/map.html) · [Первый прототип](https://cj-isus.github.io/avitolog/prototype/)

Из каталога `mvp` выполните `npm ci`, затем `npm run build:landing`. Откройте `site-dist/index.html`. Чтобы получить значения для переключателя комиссии, [сборщик](../mvp/scripts/build-landing.ts) использует те же функции, что и приложение. При переходе в приложение открывается самостоятельный пример. Данные с лендинга в него не записываются.

[GitHub Actions](../.github/workflows/knowledge-pages.yml) добавляет лендинг к сайту Quartz, сохраняя карту знаний и ранний прототип. В каталоге локальной сборки лендинга эти два раздела отсутствуют.

Шрифт Onest распространяется по [SIL Open Font License](assets/Onest-OFL.txt). Фотографии интерьеров взяты из [примеров проекта](../mvp/public/examples/) по [лицензии Pexels](https://www.pexels.com/license/). Идентификаторы фотографий совпадают с именами файлов.
