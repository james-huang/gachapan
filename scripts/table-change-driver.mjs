// Test drivers make the same explicit choice a player makes before replacing
// an unfinished table; never clear a save merely to get past the product guard.
export async function confirmTableChange(client) {
  const visible = await client.evaluate(() => {
    const confirm = document.querySelector('[data-change-confirm]');
    return Boolean(confirm?.getClientRects().length);
  });
  if (!visible) return false;
  await client.click('[data-change-confirm]');
  return true;
}
