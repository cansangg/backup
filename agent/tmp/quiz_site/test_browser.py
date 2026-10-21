from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.goto("http://127.0.0.1:5000/")
    print("标题:", page.title())
    print("URL:", page.url)
    page.screenshot(path="/tmp/test_shot.png")
    print("✅ 截图已保存")
    browser.close()
