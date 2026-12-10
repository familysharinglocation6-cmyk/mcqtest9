MeritExam — GitHub Patch Update (Updated Files Only)
====================================================

This ZIP intentionally EXCLUDES firebase-applet-config.json and src/config/appEdition.ts
so your existing Firebase project config and SSC/Class lock on GitHub stay untouched.

Steps:
1. Unzip this folder on your computer.
2. Open your GitHub repository -> Add file -> Upload files.
3. Drag and drop the unzipped files/folders (firestore.rules, firebase-blueprint.json, server.ts, src/) and Commit changes.
4. In Firebase Console -> Authentication -> Sign-in method -> Enable "Email/Password" and Save.
5. In Firebase Console -> Firestore Database -> Rules -> paste the updated firestore.rules and Publish.