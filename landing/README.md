# Страница Авитолога

[Лендинг](https://cj-isus.github.io/avitolog/) · [Демо аренды](https://cj-isus.github.io/avitolog/demo/) · [Карта знаний](https://cj-isus.github.io/avitolog/map.html) · [Первый прототип](https://cj-isus.github.io/avitolog/prototype/)

Нажмите на цену над домом, чтобы перейти к соответствующей квартире. В [инструкции](https://cj-isus.github.io/avitolog/#start) разобран пример с бюджетом 125 000 ₽. В [отдельном демо](https://cj-isus.github.io/avitolog/demo/) доступны те же карточки и редактор.

Главная страница и отдельное демо используют один [React-компонент](../mvp/src/features/rent-demo/RentDemo.tsx). Метки над домами выводятся через портал и обновляются вместе с карточками. Комиссии и бюджет хранятся в IndexedDB одного сайта, срок аренды задаётся отдельно в каждой вкладке. В скачанном HTML сохранение зависит от браузера.

### Локальный запуск

Используйте Node.js 22.12 или новее. Из корня репозитория выполните

```sh
cd mvp
npm ci
npm run build:landing
npm run serve:demo -- --outDir ../site-dist
```

Откройте [главную страницу](http://127.0.0.1:4193/) или [отдельное сравнение](http://127.0.0.1:4193/demo/). Для работы без сервера используйте файл `mvp/site-dist/demo/index.html`. [Сборщик](../mvp/scripts/pack-demo.mjs) включает в него скрипты, стили, фотографии, шрифт, иконку и лицензии.

[GitHub Actions](../.github/workflows/knowledge-pages.yml) добавляет лендинг к сайту Quartz, сохраняя карту знаний и ранний прототип. В каталоге локальной сборки лендинга эти два раздела отсутствуют.

### Иллюстрации и лицензии

Для проекта сгенерированы две композиции московского двора и вид из окна. Широкий и вертикальный варианты выбирает браузер через `picture`. Шрифт Onest распространяется по [SIL Open Font License](assets/Onest-OFL.txt). Фотографии интерьеров взяты из [примеров проекта](../mvp/public/examples/) по [лицензии Pexels](https://www.pexels.com/license/). Идентификаторы фотографий совпадают с именами файлов. [Уведомления о зависимостях](https://cj-isus.github.io/avitolog/guide/notices.html).
