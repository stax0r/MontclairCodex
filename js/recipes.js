const POTION_INGREDIENT_PREFIX = 'potion:';

function normalizeAmount(amount) {
    if (!Number.isFinite(amount)) return amount;
    return Number(amount.toFixed(12));
}

export function getPotionIngredientId(potionId) {
    return `${POTION_INGREDIENT_PREFIX}${potionId}`;
}

export function getReferencedPotionId(ingredientId) {
    return typeof ingredientId === 'string' && ingredientId.startsWith(POTION_INGREDIENT_PREFIX)
        ? ingredientId.slice(POTION_INGREDIENT_PREFIX.length)
        : null;
}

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

export function calculateRecipeCost(recipe, ingredients, potions = {}, stack = new Set()) {
    let total = 0;
    const entries = Object.entries(recipe || {});
    if (entries.length === 0) return null;

    for (const [ingredientId, quantity] of entries) {
        if (!Number.isFinite(quantity) || quantity <= 0) return null;

        const potionId = getReferencedPotionId(ingredientId);
        const price = potionId
            ? calculatePotionCost(potionId, ingredients, potions, stack)
            : ingredients[ingredientId]?.price;
        if (!Number.isFinite(price) || price < 0) {
            return null;
        }

        const lineCost = price * quantity;
        if (!Number.isFinite(lineCost) || !Number.isFinite(total + lineCost)) return null;
        total += lineCost;
    }

    return total;
}

export function calculatePotionCost(potionId, ingredients, potions, stack = new Set()) {
    if (!potionId || stack.has(potionId) || !potions[potionId]) return null;

    const recipes = getPotionRecipes(potions[potionId]);
    if (recipes.length === 0) return null;

    const nextStack = new Set(stack);
    nextStack.add(potionId);
    const costs = recipes.map((recipe) => (
        calculateRecipeCost(recipe, ingredients, potions, nextStack)
    ));
    return costs.every(Number.isFinite) ? Math.max(...costs) : null;
}

export function getHighestCostRecipeIndex(potionId, ingredients, potions) {
    const recipes = getPotionRecipes(potions[potionId]);
    if (recipes.length < 2) return 0;

    const stack = new Set([potionId]);
    const costs = recipes.map((recipe) => (
        calculateRecipeCost(recipe, ingredients, potions, stack)
    ));
    if (!costs.every(Number.isFinite)) return 0;

    return costs.reduce((highestIndex, cost, index) => (
        cost > costs[highestIndex] ? index : highestIndex
    ), 0);
}

export function assertPotionRecipesAcyclic(potionId, potions, visiting = new Set(), visited = new Set()) {
    if (visiting.has(potionId)) throw new Error('POTION_RECIPE_CYCLE');
    if (visited.has(potionId) || !potions[potionId]) return;

    const nextVisiting = new Set(visiting);
    nextVisiting.add(potionId);
    for (const recipe of getPotionRecipes(potions[potionId])) {
        for (const ingredientId of Object.keys(recipe || {})) {
            const componentPotionId = getReferencedPotionId(ingredientId);
            if (componentPotionId) {
                assertPotionRecipesAcyclic(componentPotionId, potions, nextVisiting, visited);
            }
        }
    }
    visited.add(potionId);
}

export function expandRecipeRequirements(recipe, ingredients, potions, quantity = 1, stack = new Set()) {
    if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error('INVALID_BATCH_QUANTITY');
    }

    const requiredIngredients = new Map();
    for (const [ingredientId, perPotion] of Object.entries(recipe || {})) {
        if (!Number.isFinite(perPotion) || perPotion <= 0) {
            throw new Error('INVALID_RECIPE');
        }

        const required = normalizeAmount(perPotion * quantity);
        if (!Number.isFinite(required)) throw new Error('INVALID_BATCH_QUANTITY');
        const componentPotionId = getReferencedPotionId(ingredientId);
        if (componentPotionId) {
            if (stack.has(componentPotionId)) throw new Error('POTION_RECIPE_CYCLE');
            const componentPotion = potions[componentPotionId];
            if (!componentPotion) throw new Error('POTION_NOT_FOUND');
            const componentRecipes = getPotionRecipes(componentPotion);
            const recipeIndex = getHighestCostRecipeIndex(componentPotionId, ingredients, potions);
            const componentRecipe = componentRecipes[recipeIndex];
            if (!componentRecipe || Object.keys(componentRecipe).length === 0) {
                throw new Error('MISSING_RECIPE');
            }

            const nextStack = new Set(stack);
            nextStack.add(componentPotionId);
            const componentRequirements = expandRecipeRequirements(
                componentRecipe,
                ingredients,
                potions,
                required,
                nextStack
            );
            for (const [baseIngredientId, amount] of componentRequirements) {
                const combined = normalizeAmount((requiredIngredients.get(baseIngredientId) || 0) + amount);
                if (!Number.isFinite(combined)) throw new Error('INVALID_BATCH_QUANTITY');
                requiredIngredients.set(baseIngredientId, combined);
            }
            continue;
        }

        const combined = normalizeAmount((requiredIngredients.get(ingredientId) || 0) + required);
        if (!Number.isFinite(combined)) throw new Error('INVALID_BATCH_QUANTITY');
        requiredIngredients.set(ingredientId, combined);
    }

    return requiredIngredients;
}
