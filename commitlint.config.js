/**
 * Commitlint configuration
 *
 * Enforces conventional commit messages, for example:
 *   feat(collection): add trade quantity to the items API
 *   fix(matching): exclude items with a trade quantity of zero
 *   docs(readme): describe the local setup
 */
module.exports = {
  extends: ['@commitlint/config-conventional'],
};
