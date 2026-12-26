time: 12
for: how a neural network learns

## First steps
- [ ] Press play with everything as it is. The background shows what the network thinks for each place.
- [ ] Watch **Test loss** and **Training loss** at the top right. Lower is better.
- [ ] Choose the data set **Exclusive or** and take away all hidden layers. Press play. It can't do it.
- [ ] Add one hidden layer with 3 neurons and try again.
- [ ] Hold the mouse over a neuron to see what it alone has learned.
- [ ] Hold it over a line to see that weight. You can change it by hand.
- [ ] Change the **Learning rate**: 0.001 is very slow, and 3 jumps about.

## Everything it can do
- Four data sets for groups, and two for numbers (**Problem type**).
- Other inputs: squares, products and sines of x₁ and x₂.
- **Activation**: ReLU, Tanh, Sigmoid and Linear.
- **Regularization**, noise, batch size, and how much data is kept for testing.

## Try these
- [ ] Solve **Exclusive or** with no hidden layer at all, by choosing a different input.
  > Switch on x₁x₂. The right input can replace a whole layer.
- [ ] Set the activation to **Linear** and add many layers. Can it learn the circle from x₁ and x₂?
  > No. Straight lines on top of straight lines stay straight. The bend in the activation is what gives a network its power.
- [ ] Learn the **Spiral**.
  > Try two layers of 6 to 8 neurons, ReLU or Tanh, and rate 0.03, and give it time.
- [ ] Set noise to 50 and the training share to 10%, with a big network. What happens to the two losses?
  > Training loss falls while test loss stays high or rises: the network learns the noise by heart. That is overfitting.

## Tips
- Change one thing at a time, and press the reset button before each run.
- The simulation "Gradient descent" shows what one learning step does.
