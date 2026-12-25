# CoolGram Mobile (React Native + Expo)

این نسخه موبایل کاملاً بومی (**React Native + Expo**) پیام‌رسان کول گرام است که مستقیماً به همان دیتابیس و احراز هویت **Firebase** نسخه وب متصل می‌شود (بدون باز کردن کروم یا WebView).

## ۱) اجرای سریع برای تست روی گوشی (Expo Go)
1. داخل پوشه `mobile-expo` بروید و پکیج‌ها را نصب کنید:
   ```bash
   cd mobile-expo
   npm install
   npx expo start
   ```
2. برنامه **Expo Go** را روی گوشی اندروید یا آیفون نصب کنید و QR کد را اسکن کنید.

## ۲) فعال‌سازی ورود گوگل روی اندروید
1. وارد **Firebase Console** (پروژه `midyear-carrier-0q7xb`) یا **Google Cloud Console** شوید.
2. یک **Android OAuth Client ID** با نام پکیج `studio.ai.coolgram` و اثر انگشت SHA-1 (از خروجی `eas credentials`) بسازید.
3. فایل `.env` را از روی `.env.example` بسازید و مقدار `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` را وارد کنید.

## ۳) ساخت فایل APK مستقل در ابر (بدون نیاز به Android Studio)
```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview
```
پس از پایان بیلد (حدود چند دقیقه)، لینک مستقیم دانلود فایل **`.apk`** به شما داده می‌شود که بدون کروم و با اسپلش اسکرین بومی روشن اجرا می‌شود.
