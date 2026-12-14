<?php

namespace App\Services\Ai;

use RuntimeException;

/** The AI gave no usable answer. The message is short and holds no complaint text, so it can be stored. */
class AiFailed extends RuntimeException {}
