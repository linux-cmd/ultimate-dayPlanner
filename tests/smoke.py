"""Synthetic, loopback-only browser test for Ultimate Day Planner."""
import os
import threading
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def main():
    handler = partial(QuietHandler, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f"http://127.0.0.1:{server.server_port}"
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.environ.get("PLANNER_TEST_CHROMIUM"))
                page = browser.new_page(viewport={"width": 320, "height": 750}, locale="en-US", timezone_id="Asia/Tokyo")
                page_errors, external_requests = [], []
                page.on("pageerror", lambda error: page_errors.append(str(error)))

                def local_only(route):
                    if route.request.url.startswith(origin + "/"):
                        route.continue_()
                    else:
                        external_requests.append(route.request.url)
                        route.abort()

                page.route("**/*", local_only)
                page.clock.set_fixed_time(datetime(2027, 1, 10, 3, tzinfo=timezone.utc))
                page.goto(origin + "/")
                expect(page.get_by_role("heading", name="Ultimate Day Planner")).to_be_visible()
                expect(page.locator("#month-year")).to_have_text("January 2027")
                page.get_by_role("button", name="Previous month").click()
                expect(page.locator("#month-year")).to_have_text("December 2026")
                page.get_by_role("button", name="Next month").click()
                expect(page.locator("#month-year")).to_have_text("January 2027")
                assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
                calendar = page.get_by_role("region", name="Monthly calendar")
                assert calendar.evaluate("node => node.scrollWidth > node.clientWidth")

                page.get_by_role("button", name="Add Event").click()
                event = page.get_by_role("dialog", name="Add Event")
                expect(event.get_by_label("Date:", exact=True)).to_have_value("2027-01-10")
                event.get_by_label("Date:", exact=True).fill("2027-02-02")
                event.get_by_label("Start Time:").fill("10:00")
                event.get_by_label("End Time:").fill("09:30")
                event.get_by_label("Description:").fill("Sample design review")
                event.get_by_role("button", name="Save Event").click()
                expect(event.get_by_role("alert")).to_have_text("End time must be after start time.")
                event.get_by_label("End Time:").fill("11:00")
                event.get_by_label("Star this event").check()
                event.get_by_role("button", name="Save Event").click()
                expect(event).to_be_hidden()
                expect(page.locator("#month-year")).to_have_text("February 2027")
                expect(page.locator('[data-date="2027-02-02"]')).to_contain_text("Sample design review")
                expect(page.locator('[data-date="2027-02-01"]')).not_to_contain_text("Sample design review")
                page.get_by_role("button", name="Show Starred").click()
                expect(page.get_by_text("10:00-11:00: Sample design review")).to_be_visible()
                page.get_by_role("button", name="Show All").click()
                page.reload()
                page.get_by_role("button", name="Next month").click()
                expect(page.locator('[data-date="2027-02-02"]')).to_contain_text("Sample design review")
                page.once("dialog", lambda dialog: dialog.accept())
                page.get_by_role("button", name="Delete event: Sample design review").click()
                expect(page.locator('[data-date="2027-02-02"]')).not_to_contain_text("Sample design review")

                page.get_by_role("button", name="Add Event").click()
                page.keyboard.press("Escape")
                expect(event).to_be_hidden()
                expect(page.get_by_role("button", name="Add Event")).to_be_focused()

                page.get_by_role("button", name="Tasks", exact=True).click()
                page.get_by_role("button", name="Add List", exact=False).click()
                tasklist = page.get_by_role("dialog", name="Add New Task List")
                tasklist.get_by_label("List Name:").fill("<em>Demo list</em>")
                tasklist.get_by_role("button", name="Save List").click()
                expect(page.get_by_role("heading", name="<em>Demo list</em>")).to_be_visible()
                assert page.locator(".list-card h3 em").count() == 0
                def add_task(name, starred=False):
                    page.get_by_role("button", name="Add Task", exact=False).click()
                    task = page.get_by_role("dialog", name="Add Task")
                    task.get_by_label("Due Date:").fill("2027-02-02")
                    task.get_by_label("Description:").fill(name)
                    if starred:
                        task.get_by_label("Starred Task:").check()
                    task.get_by_role("button", name="Save Task").click()

                add_task("Keep completed")
                add_task("Delete active")
                add_task("Keep starred", starred=True)
                page.get_by_role("checkbox", name="Complete task: Keep completed").click()
                page.get_by_role("listitem").filter(has_text="Delete active").get_by_role("button", name="Delete", exact=True).click()
                expect(page.get_by_text("Keep completed", exact=True)).to_be_visible()
                expect(page.get_by_text("Delete active", exact=True)).to_have_count(0)
                page.get_by_role("button", name="Show Starred").click()
                expect(page.get_by_text("Keep starred", exact=True)).to_be_visible()
                expect(page.get_by_text("Keep completed", exact=True)).to_have_count(0)
                page.reload()
                page.get_by_role("button", name="Next month").click()
                expect(page.locator('[data-date="2027-02-02"]')).to_contain_text("Keep starred")
                expect(page.locator('[data-date="2027-02-02"]')).not_to_contain_text("Keep completed")
                expect(page.locator('[data-date="2027-02-02"]')).not_to_contain_text("Sample design review")
                page.set_viewport_size({"width": 1440, "height": 900})
                assert calendar.evaluate("node => node.scrollWidth === node.clientWidth")

                blocked = browser.new_page()
                blocked.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new Error('test storage unavailable'); } });")
                blocked.goto(origin + "/")
                expect(blocked.get_by_role("status")).to_contain_text("Changes may be lost")
                expect(blocked.locator("#month-year")).not_to_be_empty()
                assert not page_errors, page_errors
                assert not external_requests, external_requests
                browser.close()
        finally:
            server.shutdown()
            thread.join()
    print("Passed: local dates, year boundary, event validation/persistence/deletion, task deletion/completion, starred filtering, keyboard dialog, mobile and storage fallback.")


if __name__ == "__main__":
    main()
