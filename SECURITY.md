# Безпека

## Як повідомити про вразливість

Не відкривайте публічний issue. Напишіть приватно через GitHub: вкладка **Security** → **Report a vulnerability**.
Повідомлення бачить лише власник репозиторію.

Опишіть, що саме не так, як це відтворити і що це дає зловмиснику.

## Яка версія підтримується

Лише остання — з гілки `master`, вона ж на сайті https://crosswander.github.io/SmartHomeDashboard/.

## Що варто знати

- Сайт лише **читає** станцію: по Bluetooth він надсилає дві команди читання і жодної команди запису. Спосіб змусити
  його записати щось у станцію — найважливіше, про що варто повідомити.
- Хмара (Firebase) — лише для власника. Ключі Firebase у збірці публічні за задумом: доступ до даних захищають правила
  Firestore.
- Ключ Telegram-бота зберігається лише в браузері: ні в резервну копію, ні в хмару він не потрапляє.

## English

Please do not open a public issue. Report privately via **Security → Report a vulnerability**. Only the latest version
on `master` (the site above) is supported. The site only reads the station over Bluetooth and never writes to it — any
way to make it write is the most important kind of report.
