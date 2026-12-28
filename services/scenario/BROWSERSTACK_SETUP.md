# BrowserStack integration setup

1. Install/keep the Scenario service dependencies from `requirements.txt`.
2. Generate a Fernet key inside the Scenario service virtual environment:

   ```powershell
   .\.venv\Scripts\python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```

3. Add the generated value to `services/scenario/.env`:

   ```dotenv
   BROWSERSTACK_TOKEN_ENCRYPTION_KEY=PASTE_GENERATED_FERNET_KEY
   ```

4. Restart the Scenario API. Open BrowserStack in the Thought Frameworks sidebar and connect with the BrowserStack username and access key from Account Settings.

Credentials are validated against the BrowserStack Automate Browser API, encrypted before being stored in MongoDB, and never sent back to the frontend. The page shows supported browser combinations, links to BrowserStack Live for manual sessions, generates a Selenium 4 starter configuration, and reads recent Automate builds and session reports.

Automated tests still need to be implemented in or connected to the user's Selenium/Appium test suite. BrowserStack Automate runs that suite when the WebDriver session is created by the test runner; the integration page does not fabricate test results or claim to launch arbitrary generated test steps by itself.

Official docs: https://www.browserstack.com/docs/automate/api-reference and https://www.browserstack.com/docs/automate/api-reference/selenium/authentication
