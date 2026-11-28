export function getPotionRecipes(potion) {
    if (Array.isArray(potion?.recipes)) return potion.recipes;
    if (potion?.recipes && typeof potion.recipes === 'object') {
        const recipes = Object.entries(potion.recipes)
            .filter(([index]) => /^\d+$/.test(index))
            .sort(([left], [right]) => Number(left) - Number(right))
            .map(([, recipe]) => recipe);
        if (recipes.length) return recipes;
    }
    return potion?.ingredients && typeof potion.ingredients === 'object'
        ? [potion.ingredients]
        : [];
}

export function calculateRecipeCost(recipe, ingredients) {
    let total = 0;
    const entries = Object.entries(recipe || {});
    if (entries.length === 0) return null;

    for (const [ingredientId, quantity] of entries) {
        const price = ingredients[ingredientId]?.price;
        if (!Number.isSafeInteger(quantity) || quantity < 1 ||
            !Number.isFinite(price) || price < 0) {
            return null;
        }

        const lineCost = price * quantity;
        if (!Number.isFinite(lineCost) || !Number.isFinite(total + lineCost)) return null;
        total += lineCost;
    }

    return total;
}
