import { test, expect } from "@playwright/test";
test("unconfigured real portal fails closed; demo clearly marked", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("尚未連接正式驗證服務。")).toBeVisible();
  await page.getByRole("link", { name: "查看匿名示範" }).click();
  await expect(page.getByText("示範模式", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "總覽", exact: true }),
  ).toBeVisible();
});
test("student dashboard, profile, tasks, documents, appointment and mobile widths", async ({
  page,
}) => {
  const issues: string[] = [];
  page.on("pageerror", (e) => issues.push(e.message));
  await page.goto("/demo");
  await expect(
    page.getByRole("heading", { name: "總覽", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("33%", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /總覽/ })).toHaveCSS(
    "background-color",
    "rgb(17, 46, 74)",
  );
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.getByRole("button", { name: /學生背景/ }).click();
  await page.getByLabel("就讀學校").fill("測試學校");
  await page.getByRole("button", { name: "儲存資料" }).click();
  await expect(page.getByRole("status")).toHaveText("已儲存");
  await page.getByRole("button", { name: /待辦事項/ }).click();
  await page
    .getByLabel("確認先修課程 / Check prerequisites status")
    .selectOption("done");
  await page.getByRole("button", { name: /總覽/ }).click();
  await expect(page.getByText("67%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /文件中心/ }).click();
  await page
    .getByLabel("選擇檔案")
    .setInputFiles({
      name: "test.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("fictional demo"),
    });
  await page.getByRole("button", { name: "上傳", exact: true }).click();
  await expect(page.getByRole("heading", { name: "test.pdf" })).toBeVisible();
  await page.getByRole("button", { name: /預約諮詢/ }).click();
  await expect(
    page.getByRole("link", { name: /開啟 IvyBridge Google 預約/ }),
  ).toHaveAttribute("href", "https://calendar.app.google/QXESU74MFC7xdMUD6");
  await page.getByLabel("希望時間（台北）").fill("2028-01-06T10:00");
  await page.getByLabel("想討論的問題").fill("demo question");
  await page.getByRole("button", { name: "提出預約需求" }).click();
  await expect(page.getByText("demo question")).toBeVisible();
  await page
    .getByText("demo question")
    .locator("..")
    .getByRole("button", { name: "取消未確認需求" })
    .click();
  await expect(
    page.getByText("demo question").locator("..").getByText("已取消"),
  ).toBeVisible();
  await page.getByRole("button", { name: /時間軸/ }).click();
  await expect(page.getByRole("heading", { name: "申請時間軸" })).toBeVisible();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Timeline", exact: true }),
  ).toBeVisible();
  expect(issues).toEqual([]);
});
test("advisor adds program and task, reviews documents and confirms demo meeting", async ({
  page,
}) => {
  await page.goto("/demo");
  await page.getByLabel("Demo role").selectOption("advisor");
  await expect(page.getByText("顧問工作區")).toBeVisible();
  await page.getByRole("button", { name: /選校與申請/ }).click();
  await page.getByLabel("學校", { exact: true }).fill("Demo University C");
  await page.getByLabel("學程", { exact: true }).fill("MSCS");
  await page.getByRole("button", { name: "新增申請", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Demo University C" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /待辦事項/ }).click();
  await page.getByLabel("任務標題").fill("New review task");
  await page.getByRole("button", { name: "指派", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "New review task" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /文件中心/ }).click();
  await page.getByText("審核文件", { exact: true }).click();
  await page.getByLabel("審核狀態").selectOption("approved");
  await page.getByLabel("給學生的回饋").fill("Looks good");
  await page.getByRole("button", { name: "儲存審核" }).click();
  await expect(
    page.getByRole("paragraph").filter({ hasText: "Looks good" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /預約諮詢/ }).click();
  await page.getByText("確認時間與顧問", { exact: true }).click();
  await page.getByRole("button", { name: "確認並建立日曆會議" }).click();
  await expect(page.getByText("示範確認，未建立 Google Meet")).toBeVisible();
  await expect(page.getByText("已確認", { exact: true })).toBeVisible();
});
test("admin assignment changes in demo", async ({ page }) => {
  await page.goto("/demo");
  await page.getByLabel("Demo role").selectOption("admin");
  await page.getByRole("button", { name: /帳號與分工/ }).click();
  await page.getByRole("button", { name: "解除 示範顧問" }).click();
  await expect(
    page.getByRole("button", { name: "指派 示範顧問" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "指派 示範顧問" }).click();
  await expect(
    page.getByRole("button", { name: "解除 示範顧問" }),
  ).toBeVisible();
});
test("privileged server endpoints reject unauthenticated calls", async ({
  request,
}) => {
  for (const path of [
    "/api/admin/invite",
    "/api/appointments/confirm",
    "/api/appointments/cancel",
    "/api/appointments/notify",
  ]) {
    const r = await request.post(path, { data: {} });
    expect(r.status()).toBe(401);
  }
});
