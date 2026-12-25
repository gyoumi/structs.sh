void never_called(void) {
    int wrong = 1;
    int other = 2;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
    wrong = other + wrong;
}
int twice(int number) {
    int result = number * 2;
    return result;
}
int main(void) {
    int answer = twice(21);
    return answer - 42;
}
